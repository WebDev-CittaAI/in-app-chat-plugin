import { expect, it } from 'vitest';
import { MessageStore } from '../../src/chat/messageStore';
import { message } from '../support/fakeServer';

it('keeps each message once and in order, however they arrive', () => {
  const store = new MessageStore();
  const [a, b, c] = [message(), message(), message()];
  store.add([c]);
  store.add([a, b]);
  store.add([b]);
  expect(store.all.map((m) => m.id)).toEqual([a.id, b.id, c.id]);
  expect(store.newestId).toBe(c.id);
});

it('orders messages of the same moment by id', () => {
  const store = new MessageStore();
  const createdAt = '2026-01-01T00:00:00.000Z';
  store.add([message({ id: 'b', createdAt }), message({ id: 'a', createdAt })]);
  expect(store.all.map((m) => m.id)).toEqual(['a', 'b']);
});

it('never loses a tick to an older copy', () => {
  const store = new MessageStore();
  const mine = message({ senderId: 'asha' });
  store.add([mine]);
  store.tick(mine.id, { readAt: '2026-01-02' });
  store.add([mine]);
  store.tick('unknown', { readAt: '2026-01-02' });
  expect(store.all).toEqual([{ ...mine, readAt: '2026-01-02' }]);
});

it('ticks only my messages from before the other side read', () => {
  const store = new MessageStore();
  const [before, theirs, after] = [message({ senderId: 'asha' }), message(), message({ senderId: 'asha' })];
  store.add([before, theirs, after]);
  store.tickAllRead('asha', theirs.createdAt);
  expect(store.all.map((m) => m.readAt !== null)).toEqual([true, false, false]);
});
