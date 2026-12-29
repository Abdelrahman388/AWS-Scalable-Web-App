// Runs once when the server starts: tell the wall that this server is alive.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { identity } = await import("./lib/identity");
  const { store } = await import("./lib/store");

  const beat = async () => {
    try {
      await store().heartbeat(await identity());
    } catch (error) {
      console.error("heartbeat failed:", (error as Error).message);
    }
  };
  void beat();
  setInterval(beat, 5000);
}
