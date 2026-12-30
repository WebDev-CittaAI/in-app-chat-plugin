import { Composer } from '../view/composer';
import { el, setAttributes, setText } from '../view/dom';
import { icon } from '../view/icons';
import { MessagePane } from '../view/messagePane';
import { nameOf } from './names';
import type { Thread } from './thread';

const BACK_ICON_SIZE = 20;

/** The open conversation. Agents can read any of them, and write after joining. */
export class ThreadView {
  readonly element: HTMLElement;
  private readonly status = el('div', { class: 'status', role: 'status' });
  private readonly pane: MessagePane;
  private readonly composer: Composer;
  private readonly offer = el('div', { class: 'offer' });
  private readonly offerText = el('p', { role: 'status' });
  private readonly join = el('button', { class: 'join', type: 'button' }, 'Answer this customer');

  constructor(
    readonly thread: Thread,
    private readonly handlers: { onBack: () => void; onJoined: () => void },
  ) {
    const empty = el('p', { class: 'note' }, 'No messages yet.');
    this.pane = new MessagePane({ source: thread, empty, nameless: 'No name' });
    this.composer = new Composer({ onSend: (body) => this.send(body), onTyping: (text) => thread.typed(text) });
    this.composer.fill(thread.draft);
    const back = el('button', { class: 'close back', type: 'button', 'aria-label': 'Back to all chats' }, icon('back', BACK_ICON_SIZE));
    back.addEventListener('click', handlers.onBack);
    this.join.addEventListener('click', () => void this.answer());
    this.offer.append(this.offerText, this.join);
    const name = nameOf(thread.customer);
    const header = el('div', { class: 'header' }, back, el('div', { class: 'names' }, el('h2', { class: 'title' }, name), this.status));
    this.element = el('section', { class: 'thread', 'aria-label': `Chat with ${name}` }, header, ...this.pane.elements, this.composer.element, this.offer);
  }

  render(): void {
    const { thread } = this;
    this.pane.render();
    const isOnline = thread.others.isAnyoneOnline;
    setText(this.status, isOnline ? 'Online' : 'Not online');
    this.status.classList.toggle('online', isOnline);
    this.composer.element.hidden = !thread.isJoined;
    this.offer.hidden = thread.isJoined;
    setText(this.offerText, this.offerMessage());
    setAttributes(this.join, { 'aria-disabled': thread.isJoining ? 'true' : null });
  }

  scrollToEnd(): void {
    this.pane.scrollToEnd();
  }

  focus(): void {
    if (this.thread.isJoined) this.composer.focus();
    else this.join.focus({ preventScroll: true });
  }

  private async answer(): Promise<void> {
    await this.thread.join();
    if (!this.element.isConnected) return; // another chat is open by now
    if (this.thread.isJoined) this.handlers.onJoined();
    this.render();
    this.focus();
  }

  private send(body: string): void {
    this.thread.send(body);
    this.render();
    this.scrollToEnd();
  }

  private offerMessage(): string {
    const { hasJoinFailed, agents } = this.thread;
    if (hasJoinFailed) return 'That did not work. Please try again.';
    if (agents.length === 0) return 'Nobody is answering this customer yet.';
    return `${agents.map(nameOf).join(', ')} is answering this customer.`;
  }
}
