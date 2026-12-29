import { identity } from "@/lib/identity";
import { store } from "@/lib/store";
import { PALETTE, SIZE, type WallUpdate } from "@/lib/wall";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const COOLDOWN_MS = 800;
const lastPaint = new Map<string, number>();

// GET /api/pixels            -> the whole wall
// GET /api/pixels?after=123  -> only what changed since event 123
export async function GET(request: Request) {
  const after = Number(new URL(request.url).searchParams.get("after") ?? 0);
  const server = await identity();
  const update: WallUpdate = {
    server, database: true, events: [], cursor: after, servers: [], outages: [],
  };
  try {
    const db = store();
    if (after > 0) {
      // Look back a little: two servers can commit ids slightly out of order.
      update.events = await db.since(Math.max(after - 20, 0), 1000);
      update.cursor = Math.max(after, update.events.at(-1)?.id ?? 0);
    } else {
      Object.assign(update, await db.snapshot());
    }
    update.servers = await db.servers();
    update.outages = await db.outages();
  } catch (error) {
    console.error("database error:", (error as Error).message);
    update.database = false;
  }
  // 200 even when the database is down, so the page still shows who answered.
  return Response.json(update, { headers: NO_STORE });
}

const inRange = (n: unknown, max: number): n is number =>
  Number.isInteger(n) && (n as number) >= 0 && (n as number) < max;

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const { x, y, color } = body ?? {};
  if (!inRange(x, SIZE) || !inRange(y, SIZE) || !inRange(color, PALETTE.length)) {
    return Response.json({ error: "Invalid pixel" }, { status: 400, headers: NO_STORE });
  }

  const visitor = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const now = Date.now();
  if (now - (lastPaint.get(visitor) ?? 0) < COOLDOWN_MS) {
    return Response.json({ error: "Slow down" }, { status: 429, headers: NO_STORE });
  }
  if (lastPaint.size > 10_000) lastPaint.clear();
  lastPaint.set(visitor, now);

  try {
    const event = await store().paint(x, y, color, await identity());
    return Response.json(event, { status: 201, headers: NO_STORE });
  } catch (error) {
    console.error("database error:", (error as Error).message);
    return Response.json({ error: "Database unavailable" }, { status: 503, headers: NO_STORE });
  }
}
