const REPEAT_MS = 3000;
const PAUSE_MS = 3000;

/** Tells the other side "typing" now and then, not on every key, and "stopped" after a pause. */
export class TypingSignal {
  private lastSentAt = -Infinity;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private readonly send: (isTyping: boolean) => void) {}

  typed(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.stop(), PAUSE_MS);
    if (Date.now() - this.lastSentAt < REPEAT_MS) return;
    this.lastSentAt = Date.now();
    this.send(true);
  }

  stop(): void {
    clearTimeout(this.timer);
    if (this.lastSentAt === -Infinity) return;
    this.lastSentAt = -Infinity;
    this.send(false);
  }
}
