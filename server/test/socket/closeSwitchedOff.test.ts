import { afterEach, expect, it, vi } from 'vitest';
import * as siteKeys from '../../src/data/siteKeyRepository';
import * as sites from '../../src/data/siteRepository';
import type { ChatServer } from '../../src/live/siteChannel';
import { RECHECK_EVERY_MS, startRechecking } from '../../src/socket/closeSwitchedOff';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('checks at least twice a minute by default', () => expect(RECHECK_EVERY_MS).toBeLessThanOrEqual(30_000));

it('keeps connections open, and keeps checking, while the database cannot be reached', async () => {
  vi.useFakeTimers();
  const socket = { data: { session: { current: { siteId: 's', keyId: 'k' } } }, emit: vi.fn(), disconnect: vi.fn() };
  const io = { of: () => ({ sockets: new Map([['1', socket]]) }) } as unknown as ChatServer;
  vi.spyOn(sites, 'findActiveSiteIds').mockRejectedValueOnce(new Error('down')).mockResolvedValue(new Set(['s']) as never);
  vi.spyOn(siteKeys, 'findActiveKeyIds').mockResolvedValue(new Set());

  const stop = startRechecking(io, 1000);
  await vi.advanceTimersByTimeAsync(1000);
  expect(socket.disconnect).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  expect(socket.disconnect).toHaveBeenCalledTimes(1);
  stop();
});
