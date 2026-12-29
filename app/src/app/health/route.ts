export const dynamic = "force-dynamic";

// Load balancer health check. Deliberately ignores the database: a DB failover
// must not make the Auto Scaling group replace healthy web servers.
export function GET() {
  return new Response("OK\n");
}
