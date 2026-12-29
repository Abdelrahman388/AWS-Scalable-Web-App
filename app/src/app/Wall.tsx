"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  PALETTE, SIZE,
  type Outage, type PixelEvent, type ServerInfo, type WallUpdate,
} from "@/lib/wall";

const CELL = 10; // canvas pixels per wall cell
const POLL_MS = 3000;
const SERVER_COLORS = ["#ff9900", "#22d3ee", "#a78bfa", "#4ade80", "#f472b6", "#facc15"];

type Point = { x: number; y: number };

export default function Wall() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cells = useRef(new Map<number, PixelEvent>());
  const cursor = useRef(0);
  const serverOrder = useRef<string[]>([]);

  const [color, setColor] = useState(5);
  const [point, setPoint] = useState<Point>({ x: SIZE / 2, y: SIZE / 2 });
  const [byServer, setByServer] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const [version, setVersion] = useState(0); // bumps when the canvas must redraw
  const [answeredBy, setAnsweredBy] = useState("");
  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [outages, setOutages] = useState<Outage[]>([]);
  const [database, setDatabase] = useState(true);
  const [online, setOnline] = useState(true);
  const [notice, setNotice] = useState("");

  const serverColor = useCallback((instance: string) => {
    let index = serverOrder.current.indexOf(instance);
    if (index < 0) index = serverOrder.current.push(instance) - 1;
    return SERVER_COLORS[index % SERVER_COLORS.length];
  }, []);

  const apply = useCallback((events: PixelEvent[]) => {
    for (const e of events) {
      const key = e.y * SIZE + e.x;
      if ((cells.current.get(key)?.id ?? 0) <= e.id) cells.current.set(key, e);
    }
    if (events.length) setVersion((v) => v + 1);
  }, []);

  const draw = useCallback((list: Iterable<PixelEvent>) => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = PALETTE[0];
    ctx.fillRect(0, 0, SIZE * CELL, SIZE * CELL);
    for (const e of list) {
      ctx.fillStyle = byServer ? serverColor(e.instance) : PALETTE[e.color];
      ctx.fillRect(e.x * CELL, e.y * CELL, CELL, CELL);
    }
  }, [byServer, serverColor]);

  useEffect(() => {
    if (!replaying) draw(cells.current.values());
  }, [version, replaying, draw]);

  // Poll for new pixels and server status.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    async function poll() {
      try {
        const res = await fetch(`/api/pixels?after=${cursor.current}`, { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const update: WallUpdate = await res.json();
        if (stopped) return;
        setOnline(true);
        setAnsweredBy(update.server.instance);
        setDatabase(update.database);
        if (update.database) {
          cursor.current = update.cursor;
          apply(update.events);
          setServers(update.servers);
          setOutages(update.outages);
        }
      } catch {
        if (!stopped) setOnline(false);
      }
      if (!stopped) timer = setTimeout(poll, POLL_MS);
    }
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [apply]);

  async function paint({ x, y }: Point) {
    if (replaying) return;
    setNotice("");
    try {
      const res = await fetch("/api/pixels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ x, y, color }),
      });
      const body = await res.json();
      if (res.ok) apply([body]);
      else setNotice(body.error ?? "Could not paint");
    } catch {
      setNotice("Could not reach the server");
    }
  }

  async function replay() {
    setReplaying(true);
    setNotice("");
    try {
      const history: PixelEvent[] = [];
      for (let after = 0; ;) {
        const res = await fetch(`/api/history?after=${after}`);
        if (!res.ok) throw new Error(String(res.status));
        const page: PixelEvent[] = await res.json();
        if (!page.length) break;
        history.push(...page);
        after = page[page.length - 1].id;
      }
      const step = Math.max(1, Math.ceil(history.length / 300)); // about 10 seconds
      const shown = new Map<number, PixelEvent>();
      for (let i = 0; i < history.length; i += step) {
        for (const e of history.slice(i, i + step)) shown.set(e.y * SIZE + e.x, e);
        draw(shown.values());
        await new Promise((done) => setTimeout(done, 33));
      }
    } catch {
      setNotice("Replay is unavailable right now");
    }
    setReplaying(false);
  }

  function pointAt(event: React.MouseEvent<HTMLCanvasElement>): Point {
    const box = event.currentTarget.getBoundingClientRect();
    const clamp = (n: number) => Math.min(SIZE - 1, Math.max(0, Math.floor(n * SIZE)));
    return {
      x: clamp((event.clientX - box.left) / box.width),
      y: clamp((event.clientY - box.top) / box.height),
    };
  }

  function onKey(event: React.KeyboardEvent) {
    const moves: Record<string, Point> = {
      ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      setPoint((p) => ({
        x: (p.x + move.x + SIZE) % SIZE,
        y: (p.y + move.y + SIZE) % SIZE,
      }));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      paint(point);
    }
  }

  const under = cells.current.get(point.y * SIZE + point.x);
  const isLive = (s: ServerInfo) => s.age < 20_000;

  return (
    <main>
      <header>
        <h1>Pixel Wall</h1>
        <p>One canvas, painted by everyone, served from two Availability Zones.</p>
      </header>

      {!online && <p className="alert">Connection lost. Trying again…</p>}
      {online && !database && (
        <p className="alert">The database is unavailable. The wall will return by itself.</p>
      )}

      <div className="layout">
        <section aria-label="Wall">
          <div className="board">
            <canvas
              ref={canvas}
              width={SIZE * CELL}
              height={SIZE * CELL}
              tabIndex={0}
              aria-label="Pixel wall. Arrow keys move, Enter paints."
              onMouseMove={(e) => setPoint(pointAt(e))}
              onClick={(e) => paint(pointAt(e))}
              onKeyDown={onKey}
            />
            <span
              className="cursor"
              style={{
                left: `${(point.x / SIZE) * 100}%`,
                top: `${(point.y / SIZE) * 100}%`,
                width: `${100 / SIZE}%`,
                height: `${100 / SIZE}%`,
              }}
            />
          </div>

          <div className="palette" role="group" aria-label="Colours">
            {PALETTE.map((hex, i) => (
              <button
                key={hex}
                style={{ background: hex }}
                aria-label={`Colour ${i + 1}`}
                aria-pressed={i === color}
                onClick={() => setColor(i)}
              />
            ))}
          </div>

          <div className="toolbar">
            <button onClick={() => setByServer((v) => !v)} aria-pressed={byServer}>
              Colour by server
            </button>
            <button onClick={replay} disabled={replaying}>
              {replaying ? "Replaying…" : "Replay history"}
            </button>
            <span className="status" role="status">
              {notice || `(${point.x}, ${point.y})${under ? ` painted via ${under.instance}` : ""}`}
            </span>
          </div>
        </section>

        <aside>
          <h2>Servers</h2>
          {servers.length === 0 && <p className="muted">Waiting for a server…</p>}
          <ul className="servers">
            {servers.map((s) => (
              <li
                key={s.instance}
                className={`${s.instance === answeredBy ? "answered" : ""} ${isLive(s) ? "" : "gone"}`}
                style={{ borderLeftColor: serverColor(s.instance) }}
              >
                <strong>{s.instance}</strong>
                <span>{s.az}</span>
                <span>{s.painted} pixels</span>
                <span>
                  {!isLive(s) ? "gone" : s.instance === answeredBy ? "answered last" : "healthy"}
                </span>
              </li>
            ))}
          </ul>

          <h2>Database outages</h2>
          {outages.length === 0 && <p className="muted">None recorded.</p>}
          <ul className="outages">
            {outages.map((o) => (
              <li key={`${o.instance}-${o.start}`}>
                {new Date(o.start).toLocaleTimeString()} ·{" "}
                {Math.max(1, Math.round((o.end - o.start) / 1000))} s
                <span className="muted"> seen by {o.instance}</span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </main>
  );
}
