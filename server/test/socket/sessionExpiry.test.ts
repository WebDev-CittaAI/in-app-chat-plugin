import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionExpiry, TOKEN_GRACE_MS } from '../../src/socket/sessionExpiry';

const START = Date.parse('2026-12-30T10:00:00Z');
const MINUTE = 60_000;
const secondsAt = (offsetMs: number) => (START + offsetMs) / 1000;

beforeEach(() => void vi.useFakeTimers({ now: START }));
afterEach(() => void vi.useRealTimers());

function setUp(lifetimeMs: number) {
  const onExpire = vi.fn();
  return { onExpire, expiry: new SessionExpiry(secondsAt(lifetimeMs), onExpire) };
}

describe('SessionExpiry', () => {
  it('ends the session once, after the token plus the grace time', () => {
    const { onExpire } = setUp(15 * MINUTE);
    vi.advanceTimersByTime(15 * MINUTE + TOKEN_GRACE_MS - 1);
    expect(onExpire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60 * MINUTE);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('is moved later by a newer token, even during the grace time', () => {
    const { onExpire, expiry } = setUp(10 * MINUTE);
    vi.advanceTimersByTime(10 * MINUTE + TOKEN_GRACE_MS - 1);
    expiry.extend(secondsAt(30 * MINUTE));
    vi.advanceTimersByTime(19 * MINUTE);
    expect(onExpire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2 * MINUTE);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('does nothing after it was stopped', () => {
    const { onExpire, expiry } = setUp(MINUTE);
    expiry.stop();
    vi.advanceTimersByTime(60 * MINUTE);
    expect(onExpire).not.toHaveBeenCalled();
  });

  it('ends immediately when the token is long gone', () => {
    const { onExpire } = setUp(-60 * MINUTE);
    vi.advanceTimersByTime(0);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('handles a time further away than one timer can wait', () => {
    const days = 40 * 24 * 60 * MINUTE;
    const { onExpire } = setUp(days);
    vi.advanceTimersByTime(days);
    expect(onExpire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(TOKEN_GRACE_MS);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });
});
