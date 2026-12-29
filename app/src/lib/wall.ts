// Shared by the browser and the server.
export const SIZE = 64;

export const PALETTE = [
  "#ffffff", "#e4e4e4", "#888888", "#222222",
  "#ffa7d1", "#e50000", "#e59500", "#a06a42",
  "#e5d900", "#94e044", "#02be01", "#00d3dd",
  "#0083c7", "#0000ea", "#cf6ee4", "#820080",
];

export type PixelEvent = {
  id: number;
  x: number;
  y: number;
  color: number;
  instance: string;
  at: number;
};

export type ServerInfo = {
  instance: string;
  az: string;
  /** Milliseconds since the last heartbeat, measured by the server. */
  age: number;
  painted: number;
};

export type Outage = { instance: string; start: number; end: number };

export type WallUpdate = {
  server: { instance: string; az: string };
  database: boolean;
  events: PixelEvent[];
  cursor: number;
  servers: ServerInfo[];
  outages: Outage[];
};
