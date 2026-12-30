import { personKey, type Person } from './personKey';

/**
 * In-process rate limiting: one token bucket per rule and person. A bucket holds up to `burst`
 * tokens and refills at `perMinute`, which allows the short bursts real clients produce while
 * capping the steady rate. People are limited, not IP addresses: behind a hosting proxy everyone
 * would share one address. Like presence, several servers would need a shared store.
 */
export type RateRule = { burst: number; perMinute: number };

// Generous on purpose: these stop flooding and runaway loops, not normal use.
export const RATE_RULES = {
  connect: { burst: 30, perMinute: 60 },
  sendMessage: { burst: 20, perMinute: 60 },
  startConversation: { burst: 5, perMinute: 5 },
  typing: { burst: 30, perMinute: 120 },
  // A client sends one receipt per unread message when it opens a conversation.
  receipt: { burst: 300, perMinute: 600 },
  // A client joins again every conversation it has open after each reconnect.
  joinConversation: { burst: 600, perMinute: 1000 },
  refreshToken: { burst: 5, perMinute: 10 },
  rest: { burst: 120, perMinute: 300 },
} as const satisfies Record<string, RateRule>;

export type RateRuleName = keyof typeof RATE_RULES;
export type ConsumeResult = { ok: true } | { ok: false; retryAfterMs: number };

type Bucket = { rule: RateRule; tokens: number; updatedAt: number; loggedAt: number };
type Options = { now?: () => number; rules?: Record<RateRuleName, RateRule>; pruneIntervalMs?: number };

const MINUTE_MS = 60_000;

export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly now: () => number;
  private readonly rules: Record<RateRuleName, RateRule>;
  private readonly timer: NodeJS.Timeout;

  constructor(options: Options = {}) {
    // Monotonic: a change of the computer's clock must not refill or drain every bucket.
    this.now = options.now ?? (() => performance.now());
    this.rules = options.rules ?? RATE_RULES;
    this.timer = setInterval(() => this.prune(), options.pruneIntervalMs ?? MINUTE_MS);
    this.timer.unref(); // housekeeping must not keep the process alive
  }

  /** Takes one token, or says how long to wait for the next one. */
  consume(ruleName: RateRuleName, person: Person): ConsumeResult {
    const rule = this.rules[ruleName];
    const at = this.now();
    const key = `${ruleName}:${personKey(person)}`;
    const bucket = this.buckets.get(key) ?? { rule, tokens: rule.burst, updatedAt: at, loggedAt: -Infinity };
    bucket.tokens = tokensAt(bucket, at);
    bucket.updatedAt = at;
    this.buckets.set(key, bucket);
    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return { ok: true };
    }
    this.logRefusal(bucket, key);
    return { ok: false, retryAfterMs: Math.ceil(((1 - bucket.tokens) / rule.perMinute) * MINUTE_MS) };
  }

  /** Drops buckets that are full again, which behave exactly like new ones. */
  prune(): void {
    const at = this.now();
    for (const [key, bucket] of this.buckets) {
      const isFull = tokensAt(bucket, at) >= bucket.rule.burst;
      if (isFull && at - bucket.loggedAt >= MINUTE_MS) this.buckets.delete(key);
    }
  }

  get size(): number {
    return this.buckets.size;
  }

  stop(): void {
    clearInterval(this.timer);
  }

  /** At most one line a minute per key, so a flood can't fill the logs too. */
  private logRefusal(bucket: Bucket, key: string): void {
    if (this.now() - bucket.loggedAt < MINUTE_MS) return;
    bucket.loggedAt = this.now();
    console.warn(`[rate] limit reached: ${key}`);
  }
}

function tokensAt(bucket: Bucket, at: number): number {
  const added = ((at - bucket.updatedAt) / MINUTE_MS) * bucket.rule.perMinute;
  return Math.min(bucket.rule.burst, bucket.tokens + Math.max(0, added));
}
