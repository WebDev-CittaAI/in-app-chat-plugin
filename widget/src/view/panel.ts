import type { ChatSession } from '../chat/chatSession';
import type { Settings } from '../settings';
import { Composer } from './composer';
import { el, setAttributes, setText } from './dom';
import { icon } from './icons';
import { MessageList } from './messageList';

const CLOSE_ICON_SIZE = 20;
const GREETING_ICON_SIZE = 24;
/** Closer to the end than this counts as reading the newest message. */
const NEAR_END_PX = 80;

type Options = { settings: Settings; session: ChatSession; onClose: () => void };

/** The chat window. */
export class Panel {
  readonly element: HTMLElement;
  private readonly status = el('div', { class: 'status', role: 'status' });
  private readonly older = el('button', { class: 'older', type: 'button' }, 'Show earlier messages');
  private readonly note = el('div', { class: 'note' });
  private readonly greeting: HTMLElement;
  private readonly scroll: HTMLElement;
  private readonly typing = el('div', { class: 'typing' });
  private readonly list: MessageList;
  private readonly composer: Composer;
  private readonly session: ChatSession;

  constructor({ settings, session, onClose }: Options) {
    this.session = session;
    this.list = new MessageList({ onRetry: (id) => session.retry(id), onDiscard: (id) => session.discard(id) });
    this.composer = new Composer({ onSend: (body) => this.send(body), onTyping: () => session.typed() });
    this.greeting = el('div', { class: 'greeting' }, el('span', {}, icon('chat', GREETING_ICON_SIZE)), settings.greeting);
    this.scroll = el('div', { class: 'scroll', tabindex: 0, role: 'region', 'aria-label': 'Messages' },
      this.older, this.note, this.greeting, this.list.element);
    this.element = el('div', { class: 'panel', id: 'panel', role: 'dialog', 'aria-label': settings.title },
      this.header(settings.title, onClose), this.scroll, this.typing, this.composer.element);
    this.older.addEventListener('click', () => void this.showOlder());
  }

  render(): void {
    const { session, list } = this;
    const wasNearEnd = this.isNearEnd();
    list.render({ myId: session.myId, messages: session.messages, outgoing: session.outgoing });
    const isWaiting = !session.isLoaded && list.isEmpty;
    this.older.hidden = !session.hasOlder;
    setAttributes(this.older, { 'aria-disabled': session.isLoadingOlder ? 'true' : null });
    this.note.hidden = !isWaiting;
    setText(this.note, session.state === 'online' || session.state === 'connecting' ? 'Loading messages…' : 'Messages appear when you are connected.');
    this.greeting.hidden = isWaiting || !list.isEmpty;
    setText(this.typing, session.others.isTyping ? 'Typing…' : '');
    setText(this.status, statusText(session));
    this.status.classList.toggle('online', session.state === 'online' && session.others.isAnyoneOnline);
    if (wasNearEnd) this.scrollToEnd();
  }

  focus(): void {
    this.composer.focus();
  }

  scrollToEnd(): void {
    this.scroll.scrollTop = this.scroll.scrollHeight;
  }

  private header(title: string, onClose: () => void): HTMLElement {
    const close = el('button', { class: 'close', type: 'button', 'aria-label': 'Close chat' }, icon('close', CLOSE_ICON_SIZE));
    close.addEventListener('click', onClose);
    return el('div', { class: 'header' }, el('div', { class: 'names' }, el('div', { class: 'title' }, title), this.status), close);
  }

  private send(body: string): void {
    this.session.send(body);
    this.render();
    this.scrollToEnd();
  }

  /** Adds messages above without moving the ones the person is looking at. */
  private async showOlder(): Promise<void> {
    if (this.session.isLoadingOlder) return;
    const fromEnd = this.scroll.scrollHeight - this.scroll.scrollTop;
    await this.session.loadOlder();
    this.render();
    this.scroll.scrollTop = this.scroll.scrollHeight - fromEnd;
    if (!this.session.hasOlder) this.scroll.focus({ preventScroll: true }); // the button is gone
  }

  private isNearEnd(): boolean {
    const { scrollHeight, scrollTop, clientHeight } = this.scroll;
    return scrollHeight - scrollTop - clientHeight < NEAR_END_PX;
  }
}

function statusText({ state, others }: ChatSession): string {
  if (state === 'signed-out') return 'Please sign in again';
  if (state === 'stopped') return 'Chat is not available';
  if (state === 'connecting') return 'Connecting…';
  if (state === 'offline') return 'No connection. Trying again…';
  return others.isAnyoneOnline ? 'Online' : 'Write to us. We reply here';
}
