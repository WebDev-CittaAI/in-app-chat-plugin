import type { Message } from '../chat/wire';
import { el, setText } from '../view/dom';
import { attachRoot } from '../view/root';
import type { InboxSession } from './inboxSession';
import type { InboxSettings } from './inboxSettings';
import { INBOX_STYLES } from './inboxStyles';
import { ListView } from './listView';
import { ThreadView } from './threadView';

/** Narrower than this shows the list or the chat, not both. */
const NARROW_PX = 680;

/** Everything on screen: the list on the left and the open chat next to it. */
export class InboxView {
  private readonly host = document.createElement('in-app-chat-inbox');
  private readonly root = el('div', { class: 'root' });
  private readonly problem = el('p', { class: 'problem', role: 'status' });
  private readonly announcer = el('div', { class: 'sr', 'aria-live': 'polite' });
  private readonly nothingOpen = el('div', { class: 'thread nothing' }, el('p', { class: 'note' }, 'Choose a chat to read it.'));
  private readonly list: ListView;
  private thread: ThreadView | null = null;
  private readonly removal = new AbortController();
  private isOnScreen = true;
  private isRenderPlanned = false;

  constructor(settings: InboxSettings, private readonly session: InboxSession) {
    this.list = new ListView(session, (id) => this.open(id));
    this.root.append(this.problem, el('div', { class: 'columns' }, this.list.element, this.nothingOpen), this.announcer);
    attachRoot(this.host, this.root, { styles: INBOX_STYLES, color: settings.color });
    this.host.style.setProperty('--in-app-chat-height', settings.height);
    settings.place(this.host);
    this.listen();
    this.render();
  }

  /** Several changes in a row are drawn once. */
  update(): void {
    if (this.isRenderPlanned) return;
    this.isRenderPlanned = true;
    queueMicrotask(() => {
      this.isRenderPlanned = false;
      this.render();
    });
  }

  announce({ senderName, body }: Message): void {
    setText(this.announcer, `${senderName || 'Customer'}: ${body}`);
  }

  remove(): void {
    this.removal.abort();
    this.host.remove();
  }

  private open(id: string): void {
    this.session.open(id);
    this.render();
    this.thread?.scrollToEnd();
    this.thread?.focus();
  }

  private back(): void {
    const id = this.session.openThread?.id;
    this.session.close();
    this.render();
    if (id) this.list.focusOn(id);
  }

  private render(): void {
    const { session, root } = this;
    const text = problemText(session);
    this.problem.hidden = text === '';
    setText(this.problem, text);
    // Signed out: customers' chats must not stay on the screen of a shared computer.
    root.classList.toggle('closed', session.state === 'signed-out' || session.state === 'stopped');
    root.classList.toggle('has-thread', session.openThread !== null);
    this.list.render();
    this.showThread();
    this.thread?.render();
  }

  private showThread(): void {
    const { openThread } = this.session;
    if ((this.thread?.thread ?? null) === openThread) return;
    this.thread?.element.remove();
    this.thread = openThread && new ThreadView(openThread, { onBack: () => this.back(), onJoined: () => this.list.show('mine') });
    this.nothingOpen.hidden = this.thread !== null;
    if (this.thread) this.list.element.after(this.thread.element);
  }

  private listen(): void {
    const { signal } = this.removal;
    document.addEventListener('visibilitychange', () => this.watch(), { signal });
    window.addEventListener('online', () => this.session.connect(), { signal });
    // The browser asks "Leave this page?" when an answer is not sent yet.
    window.addEventListener('beforeunload', (event) => {
      if (this.session.hasUnsent) event.preventDefault();
    }, { signal });
    const size = new ResizeObserver(([entry]) => this.root.classList.toggle('narrow', entry.contentRect.width < NARROW_PX));
    size.observe(this.host);
    // The website may hide the inbox behind a tab of its own. Then nothing counts as read.
    const place = new IntersectionObserver((entries) => {
      this.isOnScreen = entries.at(-1)!.isIntersecting;
      this.watch();
    });
    place.observe(this.host);
    signal.addEventListener('abort', () => [size, place].forEach((observer) => observer.disconnect()));
  }

  /** Tells the session whether the agent can see the inbox now. */
  watch(): void {
    this.session.setWatching(this.isOnScreen && document.visibilityState === 'visible');
  }
}

function problemText({ state }: InboxSession): string {
  if (state === 'signed-out') return 'Please sign in again to see the chats.';
  if (state === 'stopped') return 'The inbox is not available. The reason is in the console of this browser.';
  return state === 'offline' ? 'No connection. Trying again…' : '';
}
