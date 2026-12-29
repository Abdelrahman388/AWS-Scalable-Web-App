import { store } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await store().ping();
    return new Response("DB OK\n");
  } catch (error) {
    console.error("database error:", (error as Error).message);
    return new Response("DB ERROR\n", { status: 503 });
  }
}
