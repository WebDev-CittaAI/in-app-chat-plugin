import type { InboxPage } from '../chat/api';
import type { Conversation, Filter, InboxItem, Message, Participant } from '../chat/wire';

export const FILTERS: Filter[] = ['waiting', 'mine', 'all'];
/** How far a filter is loaded: up to `oldest`, and the rest starts at `cursor`. */
type Loaded = { oldest: string; cursor: string | null };
type Changes = { isMine: boolean; isUnread: boolean };

export const isWaiting = ({ participants }: Conversation): boolean => participants.every((p) => p.role === 'member');
export const takesPart = ({ participants }: Conversation, userId: string | null): boolean =>
  participants.some((p) => p.userId === userId);

/** Nobody ever leaves a conversation. With fewer people it is an older answer that came late. */
export const latestPeople = (known: Conversation | undefined, loaded: Conversation): Participant[] =>
  known && known.participants.length > loaded.participants.length ? known.participants : loaded.participants;

const newestFirst = (a: InboxItem, b: InboxItem): number =>
  b.lastActivityAt.localeCompare(a.lastActivityAt) || b.id.localeCompare(a.id);

/** The conversations of the site that we know about, kept up to date by live events. */
export class ConversationList {
  private items = new Map<string, InboxItem>();
  private loaded: Partial<Record<Filter, Loaded>> = {};
  /** Changed by a live event since loading began, so what is being loaded may be older. */
  private readonly touched = new Set<string>();

  get isLoaded(): boolean {
    return FILTERS.every((filter) => this.loaded[filter]);
  }

  get(id: string): InboxItem | undefined {
    return this.items.get(id);
  }

  has(id: string): boolean {
    return this.items.has(id);
  }

  /** Newest activity first. Stops where loading stopped, because there would be gaps after it. */
  visible(filter: Filter, myId: string | null): InboxItem[] {
    const end = this.loaded[filter];
    return [...this.items.values()]
      .filter((item) => matches(item, filter, myId))
      .filter((item) => !end?.cursor || item.lastActivityAt >= end.oldest)
      .sort(newestFirst);
  }

  cursor(filter: Filter): string | null {
    return this.loaded[filter]?.cursor ?? null;
  }

  beginLoading(): void {
    this.touched.clear();
  }

  /** Starts over from the first pages. What we knew before may be out of date. */
  replace(pages: Record<Filter, InboxPage>): void {
    const before = this.items;
    this.items = new Map([...before].filter(([id]) => this.touched.has(id)));
    for (const filter of FILTERS) this.append(filter, pages[filter]);
  }

  append(filter: Filter, { items, nextCursor }: InboxPage): void {
    for (const item of items) this.merge(item);
    this.loaded[filter] = { oldest: items.at(-1)?.lastActivityAt ?? '', cursor: nextCursor };
  }

  /** One conversation that was loaded by itself. */
  put(item: InboxItem): void {
    this.touched.add(item.id);
    this.merge(item);
  }

  /** Somebody joined. */
  update({ id, participants }: Conversation): void {
    this.change(id, (item) => ({ participants: latestPeople(item, { ...item, participants }) }));
  }

  receive(message: Message, { isMine, isUnread }: Changes): void {
    this.change(message.conversationId, (item) => {
      if (item.lastMessage?.id === message.id) return {};
      const isNewest = message.createdAt >= item.lastActivityAt;
      return {
        ...(isNewest ? { lastMessage: message, lastActivityAt: message.createdAt } : {}),
        unreadCount: isMine ? item.unreadCount : item.unreadCount + Number(isUnread),
      };
    });
  }

  markRead(id: string): void {
    this.change(id, () => ({ unreadCount: 0 }));
  }

  private change(id: string, changes: (item: InboxItem) => Partial<InboxItem>): void {
    const item = this.items.get(id);
    if (!item) return;
    this.touched.add(id);
    this.items.set(id, { ...item, ...changes(item) });
  }

  /** A live event may have been faster than this answer. */
  private merge(item: InboxItem): void {
    const known = this.items.get(item.id);
    const isOlder = known && this.touched.has(item.id) && known.lastActivityAt > item.lastActivityAt;
    this.items.set(item.id, { ...(isOlder ? known : item), participants: latestPeople(known, item) });
  }
}

function matches(item: InboxItem, filter: Filter, myId: string | null): boolean {
  if (filter === 'waiting') return isWaiting(item);
  return filter === 'all' || takesPart(item, myId);
}
