import type { ChatSession } from '../chat/chatSession';
import type { Message } from '../chat/wire';
import type { Settings } from '../settings';
import { textColorOn } from './color';
import { el, setText } from './dom';
import { Launcher } from './launcher';
import { Panel } from './panel';
import { addStyles } from './styles';

/** Opened chats stay open on the next page of the website, in this browser tab. */
const OPEN_KEY = 'in-app-chat:open';
/** On a dark color: a light blue "read" tick. On a light color: a dark one, and a dark focus line. */
const DARK_BLUE = '#0a3f99';
const LIGHT_BLUE = '#7ee9fb';
const WHITE = '#ffffff';
const KEY_EVENTS = ['keydown', 'keyup', 'keypress'];

/** Everything on screen: the button, the chat window, and what screen readers announce. */
export class ChatView {
  private readonly host = document.createElement('in-app-chat');
  private readonly root = el('div', { class: 'root' });
  private readonly announcer = el('div', { class: 'sr', 'aria-live': 'polite' });
  private readonly launcher: Launcher;
  private readonly panel: Panel;
  private readonly session: ChatSession;
  private readonly title: string;
  private readonly removal = new AbortController();
  private isOpen = false;
  private isRenderPlanned = false;

  constructor(settings: Settings, session: ChatSession) {
    this.session = session;
    this.title = settings.title;
    this.launcher = new Launcher(() => this.setOpen(!this.isOpen));
    this.panel = new Panel({ settings, session, onClose: () => this.setOpen(false) });
    const shadow = this.host.attachShadow({ mode: 'open' });
    addStyles(shadow);
    const onAccent = textColorOn(settings.color);
    this.root.style.setProperty('--accent', settings.color);
    this.root.style.setProperty('--on-accent', onAccent);
    this.root.style.setProperty('--tick-read', onAccent === WHITE ? LIGHT_BLUE : DARK_BLUE);
    this.root.style.setProperty('--focus', onAccent === WHITE ? settings.color : DARK_BLUE);
    this.root.classList.toggle('left', settings.position === 'left');
    this.root.append(this.panel.element, this.launcher.element, this.announcer);
    shadow.append(this.root);
    this.host.hidden = true;
    this.panel.element.hidden = true;
    this.listen();
    document.body.append(this.host);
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
    setText(this.announcer, `${senderName || 'Support'}: ${body}`);
  }

  setOpen(isOpen: boolean): void {
    if (isOpen === this.isOpen || (isOpen && this.host.hidden)) return;
    this.isOpen = isOpen;
    rememberOpen(isOpen);
    this.root.classList.toggle('open', isOpen);
    this.panel.element.hidden = !isOpen;
    this.watch();
    this.render();
    if (isOpen) {
      this.panel.scrollToEnd();
      this.panel.focus();
    } else this.launcher.element.focus({ preventScroll: true });
  }

  remove(): void {
    rememberOpen(false); // the next person starts with a closed chat
    this.removal.abort();
    this.host.remove();
  }

  /** Nothing is shown to visitors who are not signed in, or when the website is set up wrongly. */
  private render(): void {
    const { session, host } = this;
    const wasHidden = host.hidden;
    host.hidden = session.myId === null || session.state === 'stopped';
    this.launcher.render({ isOpen: this.isOpen, unread: session.unread, title: this.title });
    if (this.isOpen) this.panel.render();
    if (wasHidden && !host.hidden && wasOpen()) this.reopen();
  }

  /** After a page change: open again, but leave the keyboard focus on the page. */
  private reopen(): void {
    const focused = document.activeElement;
    this.setOpen(true);
    if (focused instanceof HTMLElement && focused !== document.body) focused.focus({ preventScroll: true });
    else (this.host.shadowRoot?.activeElement as HTMLElement | null)?.blur();
  }

  private listen(): void {
    const { signal } = this.removal;
    // Otherwise typing here would also trigger the website's own keyboard shortcuts.
    for (const name of KEY_EVENTS) this.root.addEventListener(name, (event) => event.stopPropagation());
    this.root.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !event.isComposing) this.setOpen(false);
    });
    document.addEventListener('visibilitychange', () => this.watch(), { signal });
    window.addEventListener('online', () => this.session.connect(), { signal });
    window.visualViewport?.addEventListener('resize', () => this.fitScreen(), { signal });
    window.visualViewport?.addEventListener('scroll', () => this.fitScreen(), { signal });
  }

  private watch(): void {
    this.session.setWatching(this.isOpen && document.visibilityState === 'visible');
  }

  /** On phones the keyboard covers part of the page. Use only the part that is left. */
  private fitScreen(): void {
    const { height, offsetTop } = window.visualViewport!;
    this.root.style.setProperty('--view-height', `${height}px`);
    this.root.style.setProperty('--view-top', `${offsetTop}px`);
  }
}

/** Some browsers forbid storage. Then the chat just starts closed. */
function rememberOpen(isOpen: boolean): void {
  try {
    if (isOpen) sessionStorage.setItem(OPEN_KEY, '1');
    else sessionStorage.removeItem(OPEN_KEY);
  } catch {
    // See above.
  }
}

function wasOpen(): boolean {
  try {
    return sessionStorage.getItem(OPEN_KEY) !== null;
  } catch {
    return false;
  }
}
