// Runs once when the server starts (Next.js instrumentation).
export async function register() {
  // Only on the Node.js server, where the database and storage are.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startSweeps } = await import("./lib/sweep");
    startSweeps();
  }
}
