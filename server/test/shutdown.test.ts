import { afterEach, describe, expect, it, vi } from 'vitest';
import { createShutdown } from '../src/shutdown';

afterEach(() => void vi.useRealTimers());

describe('createShutdown', () => {
  it('runs the steps in order, once, even when asked twice', async () => {
    const order: string[] = [];
    const exit = vi.fn();
    const shutDown = createShutdown([async () => void order.push('server'), async () => void order.push('database')], exit);
    await Promise.all([shutDown(), shutDown()]);
    expect(order).toEqual(['server', 'database']);
    expect(exit.mock.calls).toEqual([[0]]);
  });

  it('still closes the rest when one step fails, and reports the failure', async () => {
    const last = vi.fn(async () => undefined);
    const exit = vi.fn();
    await createShutdown([async () => { throw new Error('stuck'); }, last], exit)();
    expect(last).toHaveBeenCalled();
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('ends the process when a step never finishes', async () => {
    vi.useFakeTimers();
    const exit = vi.fn();
    void createShutdown([() => new Promise(() => undefined)], exit)();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(exit).toHaveBeenCalledWith(1);
  });
});
