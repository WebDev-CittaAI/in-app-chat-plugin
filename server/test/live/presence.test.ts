import { describe, expect, it } from 'vitest';
import type { SiteId } from '../../src/data/siteId';
import { PresenceTracker } from '../../src/live/presence';

const onA = { siteId: 'a'.repeat(24) as SiteId, userId: '42' };
const onB = { siteId: 'b'.repeat(24) as SiteId, userId: '42' };

describe('PresenceTracker', () => {
  it('reports only the first connection and the last disconnection', () => {
    const presence = new PresenceTracker();
    expect([presence.connect(onA, 's1'), presence.connect(onA, 's2')]).toEqual([true, false]);
    expect([presence.disconnect(onA, 's1'), presence.disconnect(onA, 's2')]).toEqual([false, true]);
    expect(presence.stateOf(onA)).toEqual({ online: false, lastSeenAt: expect.any(String) });
  });

  it('keeps the same user id on two sites apart', () => {
    const presence = new PresenceTracker();
    presence.connect(onA, 's1');
    expect(presence.stateOf(onB)).toEqual({ online: false, lastSeenAt: null });
    expect(presence.disconnect(onB, 's1')).toBe(false);
    expect(presence.stateOf(onA).online).toBe(true);
  });

  it('forgets the oldest "last seen" first when it is full', () => {
    const presence = new PresenceTracker(1);
    for (const person of [onA, onB]) {
      presence.connect(person, 's');
      presence.disconnect(person, 's');
    }
    expect(presence.stateOf(onA).lastSeenAt).toBeNull();
    expect(presence.stateOf(onB).lastSeenAt).not.toBeNull();
  });
});
