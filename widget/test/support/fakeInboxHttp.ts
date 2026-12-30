import { vi } from 'vitest';
import type { InboxItem, Message, Participant } from '../../src/chat/wire';

type Chat = { id: string; participants: Participant[]; messages: Message[]; unread: number };
const member = (name: string): Participant => ({ userId: name.toLowerCase(), role: 'member', name });
export const RAVI: Participant = { userId: 'ravi', role: 'agent', name: 'Ravi' };
export const MEERA: Participant = { userId: 'meera', role: 'agent', name: 'Meera' };

/** The HTTP half of the chat server for staff: every conversation of one site. */
export class FakeInboxHttp {
  chats: Chat[] = [];
  pageSize = 30;
  isDown = false;
  readonly calls: string[] = [];

  readonly fetch = vi.fn(async (url: string, { method = 'GET' }: RequestInit = {}) => {
    const { pathname, searchParams } = new URL(url);
    this.calls.push(`${method} ${pathname}`);
    if (this.isDown) throw new TypeError('Failed to fetch');
    const [, id, part] = pathname.split('/conversations')[1].split('/');
    if (!id) return Response.json(this.inbox(searchParams));
    const chat = this.chats.find((c) => c.id === id)!;
    if (part === 'messages') {
      const after = searchParams.get('after');
      return Response.json({ data: chat.messages.filter((m) => !after || m.id > after), meta: { hasMore: false } });
    }
    if (part === 'read') chat.unread = 0;
    if (part === 'participants') chat.participants = [...chat.participants, RAVI];
    return Response.json({ data: this.item(chat) });
  });

  add(customer: string, messages: Message[], agents: Participant[] = []): Chat {
    const id = messages[0].conversationId;
    const chat = { id, participants: [member(customer), ...agents], messages, unread: messages.length };
    this.chats.push(chat);
    return chat;
  }

  item({ id, participants, messages, unread }: Chat): InboxItem {
    const lastMessage = messages.at(-1)!;
    return { id, participants, lastMessage, lastActivityAt: lastMessage.createdAt, unreadCount: unread };
  }

  private inbox(query: URLSearchParams) {
    const filter = query.get('filter');
    const start = Number(query.get('cursor') ?? 0);
    const found = this.chats
      .filter(({ participants }) => (filter === 'waiting' ? participants.length === 1 : !filter || participants.includes(RAVI)))
      .map((chat) => this.item(chat))
      .sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
    const end = start + this.pageSize;
    return { data: found.slice(start, end), meta: { nextCursor: end < found.length ? String(end) : null } };
  }
}
