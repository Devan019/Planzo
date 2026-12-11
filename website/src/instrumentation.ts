/**
 * Next.js server instrumentation hook.
 * Starts the periodic event completion scheduler once in the Node.js runtime.
 */
export async function register(): Promise<void> {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NODE_ENV !== "test"
  ) {
    const { startEventCompletionScheduler } = await import(
      "@/lib/events/completion-job"
    );
    startEventCompletionScheduler();
  }
}
