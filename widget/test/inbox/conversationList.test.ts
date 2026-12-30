import { expect, it } from 'vitest';
import type { InboxItem } from '../../src/chat/wire';
import { ConversationList } from '../../src/inbox/conversationList';
import { message } from '../support/fakeServer';

const at = (minute: number) => `2026-01-01T12:0${minute}:00.000Z`;
const item = (id: string, minute: number, unreadCount = 0): InboxItem => ({
  id,
  participants: [{ userId: id, role: 'member', name: id }],
  lastActivityAt: at(minute),
  lastMessage: message({ conversationId: id, createdAt: at(minute) }),
  unreadCount,
});
const page = (items: InboxItem[], nextCursor: string | null = null) => ({ items, nextCursor });
const pages = (items: InboxItem[], cursor: string | null = null) => ({ waiting: page(items, cursor), mine: page([]), all: page(items, cursor) });
const ids = (list: ConversationList) => list.visible('waiting', 'ravi').map((i) => i.id);

it('keeps what live events said while an older answer was on its way', () => {
  const list = new ConversationList();
  list.replace(pages([item('a', 1), item('b', 2)]));
  list.beginLoading();
  list.receive(message({ conversationId: 'a', createdAt: at(5) }), { isMine: false, isUnread: true });
  list.replace(pages([item('b', 2), item('a', 1)]));
  expect(ids(list)).toEqual(['a', 'b']);
  expect(list.get('a')!.unreadCount).toBe(1);
});

it('a colleague who joined does not disappear because of an older answer', () => {
  const list = new ConversationList();
  list.replace(pages([item('a', 1)]));
  list.beginLoading();
  list.update({ ...item('a', 1), participants: [...item('a', 1).participants, { userId: 'meera', role: 'agent', name: 'Meera' }] });
  list.replace(pages([item('a', 1)]));
  expect(ids(list)).toEqual([]);
});

it('hides what lies beyond the loaded part, so no gap looks like the end', () => {
  const list = new ConversationList();
  list.replace(pages([item('c', 5), item('b', 4)], 'next'));
  list.put(item('a', 1));
  expect(ids(list)).toEqual(['c', 'b']);
  list.append('waiting', page([item('x', 3), item('a', 1)]));
  expect(ids(list)).toEqual(['c', 'b', 'x', 'a']);
});

it('counts a message once, and never my own', () => {
  const list = new ConversationList();
  list.replace(pages([item('a', 1)]));
  const incoming = message({ conversationId: 'a', createdAt: at(2) });
  list.receive(incoming, { isMine: false, isUnread: true });
  list.receive(incoming, { isMine: false, isUnread: true });
  list.receive(message({ conversationId: 'a', createdAt: at(3) }), { isMine: true, isUnread: true });
  expect(list.get('a')!.unreadCount).toBe(1);
  list.receive(message({ conversationId: 'unknown' }), { isMine: false, isUnread: true });
  expect(list.has('unknown')).toBe(false);
});
