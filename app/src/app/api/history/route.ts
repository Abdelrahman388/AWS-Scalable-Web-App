import { store } from "@/lib/store";

export const dynamic = "force-dynamic";

// Every pixel ever painted, a page at a time, for the replay.
export async function GET(request: Request) {
  const after = Math.max(Number(new URL(request.url).searchParams.get("after")) || 0, 0);
  try {
    return Response.json(await store().since(after, 2000),
      { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("database error:", (error as Error).message);
    return Response.json({ error: "Database unavailable" }, { status: 503 });
  }
}
