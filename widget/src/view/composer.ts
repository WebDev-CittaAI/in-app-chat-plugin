import { el, setAttributes } from './dom';
import { icon } from './icons';

/** The same limit as the server. */
const MAX_LENGTH = 4000;
const ICON_SIZE = 17;

type Handlers = { onSend: (body: string) => void; onTyping: (text: string) => void };

/** Where the person writes. Enter sends, Shift + Enter starts a new line. */
export class Composer {
  readonly element: HTMLFormElement;
  private readonly input = el('textarea', { rows: 1, maxlength: MAX_LENGTH, 'aria-label': 'Message', placeholder: 'Write a message…' });
  private readonly button = el('button', { class: 'send', type: 'submit', 'aria-label': 'Send message' }, icon('send', ICON_SIZE));

  constructor(private readonly handlers: Handlers) {
    this.element = el('form', { class: 'composer' }, this.input, this.button);
    this.element.addEventListener('submit', (event) => {
      event.preventDefault();
      this.send();
    });
    this.input.addEventListener('keydown', (event) => {
      // While `isComposing`, Enter chooses a word, for example in Japanese or Chinese.
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      this.send();
    });
    this.input.addEventListener('input', () => {
      this.fit();
      handlers.onTyping(this.input.value);
    });
    this.fit();
  }

  focus(): void {
    this.input.focus({ preventScroll: true });
  }

  /** What was written before and not sent. */
  fill(text: string): void {
    this.input.value = text;
    this.fit();
  }

  private send(): void {
    const body = this.input.value.trim();
    if (!body) return;
    this.input.value = '';
    this.fit();
    this.handlers.onSend(body);
    this.focus();
  }

  /** As high as the text, up to the limit in the styles. */
  private fit(): void {
    setAttributes(this.button, { 'aria-disabled': String(!this.input.value.trim()) });
    this.input.style.height = '';
    if (this.input.scrollHeight > this.input.clientHeight) this.input.style.height = `${this.input.scrollHeight}px`;
  }
}
