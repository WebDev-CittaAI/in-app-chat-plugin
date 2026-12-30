import { expect, it, vi } from 'vitest';
import type { SiteId } from '../../src/data/siteId';
import { SiteChannel, type ChatServer } from '../../src/live/siteChannel';

it('sends nothing for an empty audience, instead of to every connection of every site', () => {
  const io = { to: vi.fn() };
  const channel = new SiteChannel(io as unknown as ChatServer, 'a'.repeat(24) as SiteId);
  channel.send({ userIds: [], conversationIds: [] }, 'user-presence', { userId: 'u', online: true, lastSeenAt: null });
  expect(io.to).not.toHaveBeenCalled();
});
