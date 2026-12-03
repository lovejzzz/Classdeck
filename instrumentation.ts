// Runs once when the server starts (Next.js instrumentation).
export async function register() {
  // Only on the Node.js server, where the database and storage are.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startSweeps } = await import("./lib/sweep");
    startSweeps();
    // Assistants' scheduled tasks, and looking back at the teacher's feedback to learn from it.
    const { startAssistants } = await import("./lib/assistantmind");
    startAssistants();
  }
}
