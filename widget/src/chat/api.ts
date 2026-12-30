import { ChatProblem, toProblem } from './problem';
import type { TokenSource } from './tokens';
import type { Conversation, Filter, InboxItem, Message } from './wire';

const HISTORY_PAGE = 50;
const CATCH_UP_PAGE = 100;
const ANSWER_WITHIN_MS = 15_000;
const UNAUTHORIZED = 401;
/** The same for every tab, so two tabs that start at once end up in one conversation. */
const CONVERSATION_KEY = 'widget-support';
const INBOX_PAGE = 30;

export type InboxPage = { items: InboxItem[]; nextCursor: string | null };
export type Page = { messages: Message[]; hasMore: boolean };
type Reply<T, M = unknown> = { data: T; meta: M };

/** The HTTP half of the chat server. */
export class ChatApi {
  constructor(
    private readonly serverUrl: string,
    private readonly tokens: TokenSource,
  ) {}

  async newestConversation(): Promise<InboxItem | null> {
    const { data } = await this.call<InboxItem[]>('GET', '?limit=1');
    return data[0] ?? null;
  }

  async startConversation(): Promise<Conversation> {
    return (await this.call<Conversation>('POST', '', { clientConversationId: CONVERSATION_KEY })).data;
  }

  /** For staff: one page of the inbox, newest activity first. */
  async inbox(filter: Filter, cursor: string | null = null): Promise<InboxPage> {
    const query = new URLSearchParams({ limit: String(INBOX_PAGE) });
    if (filter !== 'all') query.set('filter', filter);
    if (cursor) query.set('cursor', cursor);
    const { data, meta } = await this.call<InboxItem[], { nextCursor: string | null }>('GET', `?${query}`);
    return { items: data, nextCursor: meta.nextCursor };
  }

  async conversation(id: string): Promise<InboxItem> {
    return (await this.call<InboxItem>('GET', `/${id}`)).data;
  }

  /** For staff: take part, which is needed to reply. */
  async takePart(conversationId: string): Promise<Conversation> {
    return (await this.call<Conversation>('POST', `/${conversationId}/participants`)).data;
  }

  /** The newest page, or the one before a message. */
  history(conversationId: string, before?: string): Promise<Page> {
    return this.page(`/${conversationId}/messages?limit=${HISTORY_PAGE}${before ? `&before=${before}` : ''}`);
  }

  missedSince(conversationId: string, after: string): Promise<Page> {
    return this.page(`/${conversationId}/messages?limit=${CATCH_UP_PAGE}&after=${after}`);
  }

  async markRead(conversationId: string): Promise<void> {
    await this.call('PUT', `/${conversationId}/read`);
  }

  private async page(path: string): Promise<Page> {
    const { data, meta } = await this.call<Message[], { hasMore: boolean }>('GET', path);
    return { messages: data, hasMore: meta.hasMore };
  }

  /** A refused token is replaced once: it may have ended a moment ago. */
  private async call<T, M = unknown>(method: string, path: string, body?: object): Promise<Reply<T, M>> {
    const token = await this.tokens.get();
    const request = { method, path, body };
    let response = await this.send(token, request);
    if (response.status === UNAUTHORIZED) {
      this.tokens.forget(token);
      response = await this.send(await this.tokens.get(), request);
    }
    const reply = await response.json().catch(() => null);
    if (response.ok && reply) return reply;
    throw toProblem(reply?.error);
  }

  private async send(token: string, { method, path, body }: { method: string; path: string; body?: object }) {
    try {
      return await fetch(`${this.serverUrl}/v1/conversations${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
        body: body && JSON.stringify(body),
        credentials: 'omit',
        signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
      });
    } catch {
      throw new ChatProblem('OFFLINE', 'The chat server did not answer');
    }
  }
}
