import { readFileSync } from "node:fs";
import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import mysql, { type Pool, type ResultSetHeader, type RowDataPacket } from "mysql2/promise";
import { identity } from "./identity";
import type { Store } from "./store";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS pixels (
     id BIGINT AUTO_INCREMENT PRIMARY KEY,
     x TINYINT UNSIGNED NOT NULL,
     y TINYINT UNSIGNED NOT NULL,
     color TINYINT UNSIGNED NOT NULL,
     instance_id VARCHAR(32) NOT NULL,
     created TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
     KEY cell (x, y))`,
  `CREATE TABLE IF NOT EXISTS servers (
     instance_id VARCHAR(32) PRIMARY KEY,
     az VARCHAR(32) NOT NULL,
     last_seen TIMESTAMP(3) NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS outages (
     id INT AUTO_INCREMENT PRIMARY KEY,
     instance_id VARCHAR(32) NOT NULL,
     started TIMESTAMP(3) NOT NULL,
     ended TIMESTAMP(3) NOT NULL)`,
];

const EVENT =
  "p.id, p.x, p.y, p.color, p.instance_id AS instance, UNIX_TIMESTAMP(p.created) * 1000 AS at";

export function mysqlStore(): Store {
  const secrets = new SecretsManagerClient({ region: process.env.REGION });
  const ssl = process.env.DB_CA ? { ca: readFileSync(process.env.DB_CA, "utf8") } : undefined;
  let pool: Pool | undefined;
  let password = "";
  let checkedAt = 0;
  let schemaReady = false;
  let downSince: number | undefined;

  async function connect() {
    // Re-read the secret every 5 minutes because RDS rotates the password.
    if (pool && Date.now() - checkedAt < 300_000) return pool;
    const secret = await secrets.send(
      new GetSecretValueCommand({ SecretId: process.env.SECRET_ARN }));
    const cred = JSON.parse(secret.SecretString ?? "{}");
    checkedAt = Date.now();
    if (!pool || cred.password !== password) {
      void pool?.end().catch(() => {});
      password = cred.password;
      pool = mysql.createPool({
        host: process.env.DB_HOST,
        database: process.env.DB_NAME,
        user: cred.username,
        password,
        ssl,
        timezone: "Z",
        connectTimeout: 5000,
        connectionLimit: 5,
        enableKeepAlive: true,
      });
    }
    return pool;
  }

  // Runs database work and records how long each outage lasted.
  async function run<T>(work: (db: Pool) => Promise<T>): Promise<T> {
    try {
      const db = await connect();
      if (!schemaReady) {
        for (const statement of SCHEMA) await db.query(statement);
        schemaReady = true;
      }
      const result = await work(db);
      if (downSince) {
        const started = new Date(downSince);
        downSince = undefined;
        const { instance } = await identity();
        await db.query(
          "INSERT INTO outages (instance_id, started, ended) VALUES (?, ?, ?)",
          [instance, started, new Date()]);
      }
      return result;
    } catch (error) {
      downSince ??= Date.now();
      checkedAt = 0; // the password may have been rotated
      throw error;
    }
  }

  async function rows(db: Pool, sql: string, values: unknown[] = []) {
    const [result] = await db.query<RowDataPacket[]>({ sql, values, timeout: 5000 });
    return result;
  }

  const toEvent = (r: RowDataPacket) => ({
    id: Number(r.id), x: r.x, y: r.y, color: r.color,
    instance: r.instance, at: Number(r.at),
  });

  return {
    snapshot: () => run(async (db) => {
      // Read the cursor first: anything painted meanwhile is sent again later.
      const [last] = await rows(db, "SELECT COALESCE(MAX(id), 0) AS id FROM pixels");
      const cells = await rows(db,
        `SELECT ${EVENT} FROM pixels p
         JOIN (SELECT MAX(id) AS id FROM pixels GROUP BY x, y) newest ON newest.id = p.id
         ORDER BY p.id`);
      return { events: cells.map(toEvent), cursor: Number(last.id) };
    }),
    since: (after, limit) => run(async (db) =>
      (await rows(db, `SELECT ${EVENT} FROM pixels p WHERE p.id > ? ORDER BY p.id LIMIT ?`,
        [after, limit])).map(toEvent)),
    paint: (x, y, color, { instance }) => run(async (db) => {
      const [result] = await db.query<ResultSetHeader>(
        "INSERT INTO pixels (x, y, color, instance_id) VALUES (?, ?, ?, ?)",
        [x, y, color, instance]);
      return { id: result.insertId, x, y, color, instance, at: Date.now() };
    }),
    heartbeat: ({ instance, az }) => run(async (db) => {
      await db.query(
        `INSERT INTO servers (instance_id, az, last_seen) VALUES (?, ?, NOW(3))
         ON DUPLICATE KEY UPDATE last_seen = NOW(3)`,
        [instance, az]);
    }),
    // Servers seen in the last hour, so terminated instances stay visible for a while.
    servers: () => run(async (db) =>
      (await rows(db,
        `SELECT s.instance_id AS instance, s.az,
                TIMESTAMPDIFF(MICROSECOND, s.last_seen, NOW(3)) / 1000 AS age,
                (SELECT COUNT(*) FROM pixels p WHERE p.instance_id = s.instance_id) AS painted
         FROM servers s WHERE s.last_seen > NOW(3) - INTERVAL 1 HOUR
         ORDER BY s.instance_id`))
        .map((r) => ({
          instance: r.instance, az: r.az,
          age: Number(r.age), painted: Number(r.painted),
        }))),
    outages: () => run(async (db) =>
      (await rows(db,
        `SELECT instance_id AS instance, UNIX_TIMESTAMP(started) * 1000 AS start,
                UNIX_TIMESTAMP(ended) * 1000 AS end
         FROM outages ORDER BY id DESC LIMIT 5`))
        .map((r) => ({ instance: r.instance, start: Number(r.start), end: Number(r.end) }))),
    ping: () => run(async (db) => {
      await rows(db, "SELECT 1");
    }),
  };
}
