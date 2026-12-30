import type { Outgoing } from '../chat/outbox';
import type { Message } from '../chat/wire';
import { el, setAttributes } from './dom';
import { icon, type IconName } from './icons';

type Options = { nameless: string; onRetry: (clientMessageId: string) => void; onDiscard: (clientMessageId: string) => void };
type Content = { myId: string | null; messages: readonly Message[]; outgoing: Outgoing[] };
type Status = 'waiting' | 'failed' | 'sent' | 'delivered' | 'read';
type Line = { key: string; body: string; createdAt: string; sender: string | null; status: Status | null; outgoingId?: string };
/** What the line looks like next to its neighbours. A row is drawn again only if this changes. */
type Look = Line & { day: string | null; isFirst: boolean };

const TICK_SIZE = 14;
const SAME_GROUP_MS = 5 * 60_000;
const TICKS: Record<Status, { icon: IconName; label: string }> = {
  waiting: { icon: 'waiting', label: 'Sending' },
  failed: { icon: 'waiting', label: 'Not sent' },
  sent: { icon: 'sent', label: 'Sent' },
  delivered: { icon: 'twice', label: 'Delivered' },
  read: { icon: 'twice', label: 'Read' },
};

export class MessageList {
  readonly element = el('ol', { class: 'list' });
  private readonly rows = new Map<string, { element: HTMLLIElement; look: string }>();

  constructor(private readonly options: Options) {}

  get isEmpty(): boolean {
    return this.rows.size === 0;
  }

  /** Keeps the rows that did not change, so selected text and the scroll position stay. */
  render(content: Content): void {
    const lines = toLines(content, this.options.nameless);
    const keys = new Set(lines.map((line) => line.key));
    for (const [key, row] of this.rows) {
      if (keys.has(key)) continue;
      row.element.remove();
      this.rows.delete(key);
    }
    lines.forEach((line, index) => {
      const element = this.row({ ...line, ...placeAfter(lines[index - 1], line) });
      const current = this.element.children[index];
      if (current !== element) this.element.insertBefore(element, current ?? null);
    });
  }

  private row(line: Look): HTMLLIElement {
    const look = JSON.stringify(line);
    const known = this.rows.get(line.key);
    if (known?.look === look) return known.element;
    const element = known?.element ?? el('li');
    setAttributes(element, { class: `row${line.sender === null ? ' mine' : ''}${line.isFirst ? ' first' : ''}` });
    element.replaceChildren(...this.content(line));
    this.rows.set(line.key, { element, look });
    return element;
  }

  private content(line: Look): HTMLElement[] {
    const { day, isFirst, sender, status, outgoingId } = line;
    const parts: HTMLElement[] = [el('div', { class: 'bubble' }, line.body, meta(line))];
    if (sender && isFirst) parts.unshift(el('div', { class: 'sender' }, sender));
    else parts[0].prepend(el('span', { class: 'sr' }, `${sender ?? 'You'}: `));
    if (day) parts.unshift(el('div', { class: 'day' }, day));
    if (status === 'failed' && outgoingId) parts.push(this.failure(outgoingId));
    return parts;
  }

  private failure(outgoingId: string): HTMLElement {
    const retry = el('button', { type: 'button' }, 'Try again');
    const discard = el('button', { type: 'button' }, 'Delete');
    retry.addEventListener('click', () => this.options.onRetry(outgoingId));
    discard.addEventListener('click', () => this.options.onDiscard(outgoingId));
    return el('div', { class: 'failed' }, 'Not sent', retry, discard);
  }
}

function toLines({ myId, messages, outgoing }: Content, nameless: string): Line[] {
  const stored = messages.map((message): Line => {
    const isMine = message.senderId === myId;
    return {
      // The same key as while it was on its way, so the row stays where it is.
      key: isMine && message.clientMessageId ? `mine:${message.clientMessageId}` : message.id,
      body: message.body,
      createdAt: message.createdAt,
      sender: isMine ? null : message.senderName || nameless,
      status: isMine ? statusOf(message) : null,
    };
  });
  const onTheirWay = outgoing.map(({ clientMessageId, body, createdAt, hasFailed }): Line => ({
    key: `mine:${clientMessageId}`,
    body,
    createdAt,
    sender: null,
    status: hasFailed ? 'failed' : 'waiting',
    outgoingId: clientMessageId,
  }));
  return [...stored, ...onTheirWay];
}

function statusOf({ readAt, deliveredAt }: Message): Status {
  if (readAt) return 'read';
  return deliveredAt ? 'delivered' : 'sent';
}

function placeAfter(previous: Line | undefined, line: Line): { day: string | null; isFirst: boolean } {
  const day = dayLabel(line.createdAt);
  const isNewDay = !previous || dayLabel(previous.createdAt) !== day;
  const isFar = !previous || Date.parse(line.createdAt) - Date.parse(previous.createdAt) > SAME_GROUP_MS;
  return { day: isNewDay ? day : null, isFirst: isNewDay || isFar || previous.sender !== line.sender };
}

function dayLabel(iso: string): string {
  const date = new Date(iso);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === new Date().toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

function meta({ createdAt, status }: Line): HTMLElement {
  const time = new Date(createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (!status) return el('div', { class: 'meta' }, time);
  const { icon: name, label } = TICKS[status];
  const tick = el('span', { class: 'tick', title: label }, icon(name, TICK_SIZE));
  return el('div', { class: `meta ${status}` }, time, tick, el('span', { class: 'sr' }, label));
}
