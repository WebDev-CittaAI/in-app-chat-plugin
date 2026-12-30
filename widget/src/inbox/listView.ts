import type { Filter, InboxItem } from '../chat/wire';
import { el, setAttributes, setText } from '../view/dom';
import { FILTERS, isWaiting, takesPart } from './conversationList';
import type { InboxSession } from './inboxSession';
import { nameOf } from './names';

const LABELS: Record<Filter, string> = { waiting: 'Waiting', mine: 'Mine', all: 'All' };
const EMPTY: Record<Filter, string> = {
  waiting: 'No customer is waiting.',
  mine: 'You have not answered any chat yet.',
  all: 'No customer has written yet.',
};
type Row = { element: HTMLLIElement; button: HTMLButtonElement; look: string };

/** The conversations, in three groups. */
export class ListView {
  readonly element: HTMLElement;
  private filter: Filter = 'waiting';
  private readonly tabs = new Map<Filter, HTMLButtonElement>();
  private readonly list = el('ul', { class: 'chats' });
  private readonly note = el('p', { class: 'note' });
  private readonly more = el('button', { class: 'older', type: 'button' }, 'Show more');
  private readonly rows = new Map<string, Row>();

  constructor(
    private readonly session: InboxSession,
    private readonly onOpen: (id: string) => void,
  ) {
    for (const filter of FILTERS) this.tabs.set(filter, this.tab(filter));
    this.more.addEventListener('click', () => void session.loadMore(this.filter));
    this.element = el('div', { class: 'side' },
      el('div', { class: 'tabs', role: 'group', 'aria-label': 'Which chats' }, ...this.tabs.values()),
      el('div', { class: 'chats-scroll' }, this.list, this.note, this.more));
  }

  render(): void {
    const { session, filter } = this;
    this.tabs.forEach((tab, name) => {
      setAttributes(tab, { 'aria-pressed': String(name === filter) });
      setText(tab, `${LABELS[name]}${this.count(name)}`);
    });
    const items = session.list.visible(filter, session.myId);
    this.renderRows(items);
    const isLoading = !session.list.isLoaded;
    this.note.hidden = items.length > 0;
    setText(this.note, isLoading ? 'Loading chats…' : EMPTY[filter]);
    this.more.hidden = !session.list.cursor(filter);
  }

  show(filter: Filter): void {
    this.filter = filter;
    this.render();
  }

  /** Back from a chat on a narrow screen: the keyboard goes on where it was. */
  focusOn(id: string): void {
    this.rows.get(id)?.button.focus();
  }

  private tab(filter: Filter): HTMLButtonElement {
    const button = el('button', { class: 'tab', type: 'button' });
    button.addEventListener('click', () => this.show(filter));
    return button;
  }

  /** How many customers wait, and how many of my chats have something new. */
  private count(filter: Filter): string {
    if (filter === 'all') return '';
    const { list, myId } = this.session;
    const items = list.visible(filter, myId).filter((item) => filter === 'waiting' || item.unreadCount > 0);
    if (items.length === 0) return '';
    return ` (${items.length}${list.cursor(filter) ? '+' : ''})`;
  }

  /** Keeps the rows that did not change, so the keyboard focus stays. */
  private renderRows(items: InboxItem[]): void {
    const ids = new Set(items.map((item) => item.id));
    for (const [id, row] of this.rows) {
      if (ids.has(id)) continue;
      row.element.remove();
      this.rows.delete(id);
    }
    items.forEach((item, index) => {
      const { element } = this.row(item);
      const current = this.list.children[index];
      if (current !== element) this.list.insertBefore(element, current ?? null);
    });
  }

  private row(item: InboxItem): Row {
    const row = this.rows.get(item.id) ?? this.addRow(item.id);
    const content = describe(item, this.session.myId);
    const look = JSON.stringify(content);
    setAttributes(row.button, { 'aria-current': this.session.openThread?.id === item.id ? 'true' : null });
    if (row.look === look) return row;
    row.look = look;
    row.button.replaceChildren(
      el('span', { class: 'who' }, content.name),
      el('span', { class: 'when' }, content.when),
      el('span', { class: 'last' }, content.preview),
      el('span', { class: 'count', hidden: !content.unread }, content.unread, el('span', { class: 'sr' }, ' new')),
      el('span', { class: `with${content.isWaiting ? ' waiting' : ''}` }, content.answeredBy),
    );
    return row;
  }

  private addRow(id: string): Row {
    const button = el('button', { class: 'chat', type: 'button' });
    button.addEventListener('click', () => this.onOpen(id));
    const row = { element: el('li', {}, button), button, look: '' };
    this.rows.set(id, row);
    return row;
  }
}

const MOST_SHOWN = 99;

function describe(item: InboxItem, myId: string | null) {
  const { participants, lastMessage, unreadCount, lastActivityAt } = item;
  const agents = participants.filter((p) => p.role !== 'member');
  const isWaitingNow = isWaiting(item);
  // A colleague's chat is theirs to read, so it does not ask for attention here.
  const isForMe = isWaitingNow || takesPart(item, myId);
  return {
    name: nameOf(participants.find((p) => p.role === 'member')),
    when: shortTime(lastActivityAt),
    preview: lastMessage ? `${lastMessage.senderId === myId ? 'You: ' : ''}${lastMessage.body}` : 'No messages yet',
    unread: isForMe && unreadCount > 0 ? (unreadCount > MOST_SHOWN ? `${MOST_SHOWN}+` : String(unreadCount)) : '',
    isWaiting: isWaitingNow,
    answeredBy: isWaitingNow ? 'Waiting' : `With ${agents.map((p) => (p.userId === myId ? 'you' : nameOf(p))).join(', ')}`,
  };
}

function shortTime(iso: string): string {
  const date = new Date(iso);
  const isToday = date.toDateString() === new Date().toDateString();
  if (isToday) return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
