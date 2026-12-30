import type { ChatSession } from '../chat/chatSession';
import type { Settings } from '../settings';
import { Composer } from './composer';
import { el, setText } from './dom';
import { icon } from './icons';
import { MessagePane } from './messagePane';

const CLOSE_ICON_SIZE = 20;
const GREETING_ICON_SIZE = 24;

type Options = { settings: Settings; session: ChatSession; onClose: () => void };

/** The chat window. */
export class Panel {
  readonly element: HTMLElement;
  private readonly status = el('div', { class: 'status', role: 'status' });
  private readonly pane: MessagePane;
  private readonly composer: Composer;
  private readonly session: ChatSession;

  constructor({ settings, session, onClose }: Options) {
    this.session = session;
    this.composer = new Composer({ onSend: (body) => this.send(body), onTyping: (text) => text.trim() && session.typed() });
    const greeting = el('div', { class: 'greeting' }, el('span', {}, icon('chat', GREETING_ICON_SIZE)), settings.greeting);
    this.pane = new MessagePane({ source: session, empty: greeting, nameless: 'Support' });
    this.element = el('div', { class: 'panel', id: 'panel', role: 'dialog', 'aria-label': settings.title },
      this.header(settings.title, onClose), ...this.pane.elements, this.composer.element);
  }

  render(): void {
    const { session } = this;
    this.pane.render();
    setText(this.status, statusText(session));
    this.status.classList.toggle('online', session.state === 'online' && session.others.isAnyoneOnline);
  }

  focus(): void {
    this.composer.focus();
  }

  scrollToEnd(): void {
    this.pane.scrollToEnd();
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
}

function statusText({ state, others }: ChatSession): string {
  if (state === 'signed-out') return 'Please sign in again';
  if (state === 'stopped') return 'Chat is not available';
  if (state === 'connecting') return 'Connecting…';
  if (state === 'offline') return 'No connection. Trying again…';
  return others.isAnyoneOnline ? 'Online' : 'Write to us. We reply here';
}
