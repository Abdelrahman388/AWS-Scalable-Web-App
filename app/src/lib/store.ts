// Where the wall is saved: RDS MySQL on AWS, memory on your own computer.
import type { Identity } from "./identity";
import { memoryStore } from "./store-memory";
import { mysqlStore } from "./store-mysql";
import type { Outage, PixelEvent, ServerInfo } from "./wall";

export interface Store {
  /** Current colour of every painted cell, plus the newest event id. */
  snapshot(): Promise<{ events: PixelEvent[]; cursor: number }>;
  /** Events with an id greater than `after`, oldest first. */
  since(after: number, limit: number): Promise<PixelEvent[]>;
  paint(x: number, y: number, color: number, server: Identity): Promise<PixelEvent>;
  heartbeat(server: Identity): Promise<void>;
  servers(): Promise<ServerInfo[]>;
  outages(): Promise<Outage[]>;
  ping(): Promise<void>;
}

// Kept on globalThis so every route in one process shares the same store.
const shared = globalThis as unknown as { wallStore?: Store };

export function store(): Store {
  return (shared.wallStore ??= process.env.DB_HOST ? mysqlStore() : memoryStore());
}
