import { textColorOn, WHITE } from './color';
import { SHARED_STYLES } from './styles';

/** On a dark color: a light blue "read" tick. On a light color: a dark one, and a dark focus line. */
const DARK_BLUE = '#0a3f99';
const LIGHT_BLUE = '#7ee9fb';
const KEY_EVENTS = ['keydown', 'keyup', 'keypress'];

/**
 * Puts `root` in a shadow root of `host`, so the website's styles don't reach it and ours don't
 * reach the website. Constructed style sheets also work on websites that forbid inline styles.
 */
export function attachRoot(host: HTMLElement, root: HTMLElement, { styles, color }: { styles: string; color: string }): void {
  const shadow = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(SHARED_STYLES + styles);
  shadow.adoptedStyleSheets = [sheet];
  const onAccent = textColorOn(color);
  root.style.setProperty('--accent', color);
  root.style.setProperty('--on-accent', onAccent);
  root.style.setProperty('--tick-read', onAccent === WHITE ? LIGHT_BLUE : DARK_BLUE);
  root.style.setProperty('--focus', onAccent === WHITE ? color : DARK_BLUE);
  // Otherwise typing here would also trigger the website's own keyboard shortcuts.
  for (const name of KEY_EVENTS) root.addEventListener(name, (event) => event.stopPropagation());
  shadow.append(root);
}
