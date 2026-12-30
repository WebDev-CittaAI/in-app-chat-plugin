import { vi } from 'vitest';
import type { Message } from '../../src/chat/wire';

type Listener = (...args: any[]) => void;
type Answer = (payload: any) => unknown;

/** Stands in for Socket.IO's client. `io` in the widget returns the newest one. */
export class FakeSocket {
  connected = false;
  readonly sent: { event: string; payload: any }[] = [];
  readonly answers: Record<string, Answer> = {};
  /** What the next attempts to connect meet. Connects when empty. */
  readonly refusals: unknown[] = [];
  attempts = 0;
  private readonly listeners = new Map<string, Listener[]>();

  on(event: string, listener: Listener): void {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
  }

  off(): void {
    this.listeners.clear();
  }

  receive(event: string, ...args: unknown[]): void {
    this.listeners.get(event)?.forEach((listener) => listener(...args));
  }

  connect(): void {
    this.attempts += 1;
    if (this.refusals.length > 0) return this.receive('connect_error', { data: this.refusals.shift() });
    this.connected = true;
    this.receive('connect');
  }

  disconnect(): void {
    if (!this.connected) return;
    this.connected = false;
    this.receive('disconnect');
  }

  emit(event: string, payload: unknown): void {
    this.sent.push({ event, payload });
  }

  timeout(): { emitWithAck: (event: string, payload: unknown) => Promise<unknown> } {
    return {
      emitWithAck: async (event, payload) => {
        this.emit(event, payload);
        return (this.answers[event] ?? (() => ({ data: { presence: [] } })))(payload);
      },
    };
  }

  payloads(event: string): any[] {
    return this.sent.filter((e) => e.event === event).map((e) => e.payload);
  }
}

let nextMessage = 0;
export function message(changes: Partial<Message> = {}): Message {
  nextMessage += 1;
  return {
    id: `m${String(nextMessage).padStart(5, '0')}`,
    conversationId: 'c1',
    senderId: 'ravi',
    senderRole: 'agent',
    senderName: 'Ravi',
    body: `Message ${nextMessage}`,
    clientMessageId: null,
    deliveredAt: null,
    readAt: null,
    createdAt: new Date(Date.UTC(2026, 0, 1, 12, 0, nextMessage)).toISOString(),
    ...changes,
  };
}

/** The HTTP half, with one conversation at most. */
export class FakeHttp {
  messages: Message[] = [];
  unread = 0;
  hasConversation = true;
  readonly calls: string[] = [];
  /** Statuses for the next calls, instead of an answer. 0 means the network is down. */
  readonly failures: number[] = [];

  readonly fetch = vi.fn(async (url: string, { method = 'GET' }: RequestInit = {}) => {
    const { pathname, searchParams } = new URL(url);
    this.calls.push(`${method} ${pathname}`);
    const failure = this.failures.shift();
    if (failure === 0) throw new TypeError('Failed to fetch');
    if (failure) return Response.json({ error: { code: failure === 401 ? 'UNAUTHORIZED' : 'SERVER_ERROR', message: 'No' } }, { status: failure });
    if (method === 'PUT') return Response.json({ data: { readAt: '' } });
    if (method === 'POST') this.hasConversation = true;
    if (pathname.endsWith('/messages')) return Response.json(this.page(searchParams));
    const conversation = { id: 'c1', unreadCount: this.unread };
    return Response.json({ data: method === 'POST' ? conversation : this.hasConversation ? [conversation] : [] });
  });

  private page(query: URLSearchParams) {
    const limit = Number(query.get('limit'));
    const [before, after] = [query.get('before'), query.get('after')];
    if (after) {
      const later = this.messages.filter((m) => m.id > after);
      return { data: later.slice(0, limit), meta: { hasMore: later.length > limit } };
    }
    const earlier = this.messages.filter((m) => !before || m.id < before);
    return { data: earlier.slice(-limit), meta: { hasMore: earlier.length > limit } };
  }
}
