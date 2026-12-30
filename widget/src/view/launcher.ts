import { el, setAttributes, setText } from './dom';
import { icon } from './icons';

const MOST_SHOWN = 99;
const ICON_SIZE = 26;

/** The round button in the corner, with the number of unread messages. */
export class Launcher {
  readonly element: HTMLButtonElement;
  private readonly badge = el('span', { class: 'badge', 'aria-hidden': 'true' });
  private readonly chatIcon = icon('chat', ICON_SIZE);
  private readonly closeIcon = icon('close', ICON_SIZE);

  constructor(onClick: () => void) {
    this.element = el('button', { class: 'launcher', type: 'button', 'aria-haspopup': 'dialog' }, this.chatIcon, this.closeIcon, this.badge);
    this.element.addEventListener('click', onClick);
  }

  render({ isOpen, unread, title }: { isOpen: boolean; unread: number; title: string }): void {
    const news = unread === 1 ? ', 1 new message' : `, ${unread} new messages`;
    const label = isOpen ? 'Close chat' : `${title}${unread ? news : ''}`;
    setAttributes(this.element, { 'aria-label': label, 'aria-expanded': String(isOpen) });
    setAttributes(this.chatIcon, { hidden: isOpen });
    setAttributes(this.closeIcon, { hidden: !isOpen });
    this.badge.hidden = isOpen || unread === 0;
    setText(this.badge, unread > MOST_SHOWN ? `${MOST_SHOWN}+` : String(unread));
  }
}
