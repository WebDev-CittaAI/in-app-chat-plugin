const FORCE_EXIT_MS = 10_000;

type Exit = (code: number) => void;

/**
 * Stops the server in order, once, however many times it is asked. If something hangs, the
 * process still ends.
 */
export function createShutdown(steps: (() => Promise<void>)[], exit: Exit = process.exit): () => Promise<void> {
  let running: Promise<void> | null = null;

  async function run(): Promise<void> {
    const deadline = setTimeout(() => exit(1), FORCE_EXIT_MS);
    deadline.unref();
    let code = 0;
    for (const step of steps) {
      await step().catch((err) => {
        console.error('[shutdown] a step failed:', err);
        code = 1;
      });
    }
    clearTimeout(deadline);
    exit(code);
  }
  return () => (running ??= run());
}
