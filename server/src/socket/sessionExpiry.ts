/** How long after the token expires a new one may still arrive: slow network, clocks that differ. */
export const TOKEN_GRACE_MS = 60_000;

// setTimeout fires immediately for anything longer than this.
const MAX_TIMER_MS = 2 ** 31 - 1;
const MS_PER_SECOND = 1000;

/**
 * Closes a connection once its token has run out. The token is checked when a socket connects;
 * without this, the socket would stay signed in for as long as it stays open.
 */
export class SessionExpiry {
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private expiresAt: number,
    private readonly onExpire: () => void,
  ) {
    this.arm();
  }

  get current(): number {
    return this.expiresAt;
  }

  /** Continues the session with a newer token's expiry time (seconds since 1970). */
  extend(expiresAt: number): void {
    this.expiresAt = expiresAt;
    this.arm();
  }

  stop(): void {
    clearTimeout(this.timer);
  }

  private arm(): void {
    clearTimeout(this.timer);
    const remaining = this.expiresAt * MS_PER_SECOND + TOKEN_GRACE_MS - Date.now();
    const wait = Math.min(Math.max(0, remaining), MAX_TIMER_MS);
    this.timer = setTimeout(() => (remaining > MAX_TIMER_MS ? this.arm() : this.onExpire()), wait);
    this.timer.unref();
  }
}
