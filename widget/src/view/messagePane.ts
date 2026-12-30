import type { MessageSource } from '../chat/source';
import { el, setAttributes, setText } from './dom';
import { MessageList } from './messageList';

/** Closer to the end than this counts as reading the newest message. */
const NEAR_END_PX = 80;

type Options = {
  source: MessageSource;
  /** Shown instead of messages when there are none. */
  empty: HTMLElement;
  /** For people whose name we don't know. */
  nameless: string;
};

/** The messages of one conversation, with earlier ones on request, and "Typing…" below. */
export class MessagePane {
  readonly elements: HTMLElement[];
  private readonly older = el('button', { class: 'older', type: 'button' }, 'Show earlier messages');
  private readonly note = el('div', { class: 'note' });
  private readonly scroll: HTMLElement;
  private readonly typing = el('div', { class: 'typing' });
  private readonly list: MessageList;

  constructor(private readonly options: Options) {
    const { source, empty, nameless } = options;
    this.list = new MessageList({ nameless, onRetry: (id) => source.retry(id), onDiscard: (id) => source.discard(id) });
    this.scroll = el('div', { class: 'scroll', tabindex: 0, role: 'region', 'aria-label': 'Messages' },
      this.older, this.note, empty, this.list.element);
    this.elements = [this.scroll, this.typing];
    this.older.addEventListener('click', () => void this.showOlder());
  }

  render(): void {
    const { list, options: { source, empty } } = this;
    const wasNearEnd = this.isNearEnd();
    list.render({ myId: source.myId, messages: source.messages, outgoing: source.outgoing });
    const isWaiting = !source.isLoaded && list.isEmpty;
    this.older.hidden = !source.hasOlder;
    setAttributes(this.older, { 'aria-disabled': source.isLoadingOlder ? 'true' : null });
    this.note.hidden = !isWaiting;
    const canLoad = source.state === 'online' || source.state === 'connecting';
    setText(this.note, canLoad ? 'Loading messages…' : 'Messages appear when you are connected.');
    empty.hidden = isWaiting || !list.isEmpty;
    setText(this.typing, source.others.isTyping ? 'Typing…' : '');
    if (wasNearEnd) this.scrollToEnd();
  }

  scrollToEnd(): void {
    this.scroll.scrollTop = this.scroll.scrollHeight;
  }

  /** Adds messages above without moving the ones the person is looking at. */
  private async showOlder(): Promise<void> {
    const { source } = this.options;
    if (source.isLoadingOlder) return;
    const fromEnd = this.scroll.scrollHeight - this.scroll.scrollTop;
    await source.loadOlder();
    this.render();
    this.scroll.scrollTop = this.scroll.scrollHeight - fromEnd;
    if (!source.hasOlder) this.scroll.focus({ preventScroll: true }); // the button is gone
  }

  private isNearEnd(): boolean {
    const { scrollHeight, scrollTop, clientHeight } = this.scroll;
    return scrollHeight - scrollTop - clientHeight < NEAR_END_PX;
  }
}
