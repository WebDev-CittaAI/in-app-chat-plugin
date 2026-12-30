import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SiteId } from '../../src/data/siteId';
import { RATE_RULES, RateLimiter, type RateRuleName } from '../../src/live/rateLimiter';

const siteA = 'a'.repeat(24) as SiteId;
const siteB = 'b'.repeat(24) as SiteId;
const someone = { siteId: siteA, userId: 'u' };

let limiter: RateLimiter;
afterEach(() => limiter.stop());

/** A clock we move by hand. sendMessage: 3 at once, one more per second. */
function setUp() {
  let time = 1_000_000;
  const rules = { ...RATE_RULES, sendMessage: { burst: 3, perMinute: 60 } };
  limiter = new RateLimiter({ now: () => time, rules });
  const use = (person = someone, rule: RateRuleName = 'sendMessage') => limiter.consume(rule, person);
  return { use, advance: (ms: number) => void (time += ms) };
}

describe('RateLimiter', () => {
  it('allows a burst, then refuses and says how long to wait', () => {
    const { use, advance } = setUp();
    expect([use(), use(), use()].every((r) => r.ok)).toBe(true);
    expect(use()).toEqual({ ok: false, retryAfterMs: 1000 });
    advance(400);
    expect(use()).toEqual({ ok: false, retryAfterMs: 600 });
  });

  it('refills at the steady rate and never above the burst', () => {
    const { use, advance } = setUp();
    for (let i = 0; i < 3; i++) use();
    advance(1000);
    expect([use().ok, use().ok]).toEqual([true, false]);
    advance(60 * 60_000);
    expect([use(), use(), use(), use()].map((r) => r.ok)).toEqual([true, true, true, false]);
  });

  it('does not refill from a clock that moves backwards', () => {
    const { use, advance } = setUp();
    for (let i = 0; i < 3; i++) use();
    advance(-5000);
    expect(use().ok).toBe(false);
  });

  it('counts each person, each site and each rule on its own', () => {
    const { use } = setUp();
    for (let i = 0; i < 4; i++) use();
    expect(use().ok).toBe(false);
    expect(use({ siteId: siteA, userId: 'other' }).ok).toBe(true);
    expect(use({ siteId: siteB, userId: 'u' }).ok).toBe(true);
    expect(use(someone, 'typing').ok).toBe(true);
  });

  it('forgets people who have been quiet, and only them', () => {
    const { use, advance } = setUp();
    use();
    for (let i = 0; i < 4; i++) use({ siteId: siteA, userId: 'busy' });
    advance(2000);
    limiter.prune();
    expect(limiter.size).toBe(1);
    advance(61_000);
    limiter.prune();
    expect(limiter.size).toBe(0);
  });

  it('writes one log line a minute for a flood', () => {
    const { use, advance } = setUp();
    for (let i = 0; i < 50; i++) use();
    expect(vi.mocked(console.warn)).toHaveBeenCalledTimes(1);
    advance(61_000);
    for (let i = 0; i < 50; i++) use();
    expect(vi.mocked(console.warn)).toHaveBeenCalledTimes(2);
  });
});
