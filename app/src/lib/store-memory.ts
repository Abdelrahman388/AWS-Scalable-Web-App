import type { Store } from "./store";
import type { PixelEvent, ServerInfo } from "./wall";

export function memoryStore(): Store {
  const events: PixelEvent[] = [];
  const servers = new Map<string, ServerInfo & { lastSeen: number }>();

  return {
    async snapshot() {
      const cells = new Map<string, PixelEvent>();
      for (const e of events) cells.set(`${e.x},${e.y}`, e);
      return {
        events: [...cells.values()].sort((a, b) => a.id - b.id),
        cursor: events.length,
      };
    },
    async since(after, limit) {
      return events.slice(after, after + limit);
    },
    async paint(x, y, color, server) {
      const event = {
        id: events.length + 1, x, y, color,
        instance: server.instance, at: Date.now(),
      };
      events.push(event);
      return event;
    },
    async heartbeat({ instance, az }) {
      servers.set(instance, { instance, az, lastSeen: Date.now(), age: 0, painted: 0 });
    },
    async servers() {
      return [...servers.values()].map((s) => ({
        ...s,
        age: Date.now() - s.lastSeen,
        painted: events.filter((e) => e.instance === s.instance).length,
      }));
    },
    async outages() {
      return [];
    },
    async ping() {},
  };
}
