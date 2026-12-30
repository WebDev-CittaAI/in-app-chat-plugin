import { folderOf, readColor, readSource, type SourceOptions } from '../settings';
import type { GetToken } from '../chat/tokens';

/** What a website can set. Everything except the way to get a token is optional. */
export type InboxOptions = SourceOptions & {
  /** Where the inbox goes, such as "#support-chats". Left out: where the script tag is. */
  target?: string | HTMLElement;
  /** Any CSS height, such as "80vh" or "100%". */
  height?: string;
  /** Main color, such as "#043282". */
  color?: string;
};
export type InboxSettings = { getToken: GetToken; serverUrl: string; color: string; height: string; place: (inbox: HTMLElement) => void };

const DEFAULT_HEIGHT = 'min(720px, 90vh)';

export function readInboxSettings(options: InboxOptions, script: HTMLScriptElement | null): InboxSettings {
  const scriptFolder = script?.src ? folderOf(script.src) : null;
  const { color, height = DEFAULT_HEIGHT, target } = options;
  return { ...readSource(options, scriptFolder), color: readColor(color), height, place: placeIn(target, script) };
}

function placeIn(target: InboxOptions['target'], script: HTMLScriptElement | null): InboxSettings['place'] {
  const element = typeof target === 'string' ? document.querySelector(target) : target;
  if (element) return (inbox) => element.append(inbox);
  if (target) throw new Error(`There is no "${String(target)}" on this page`);
  // In the page's <head> it would be invisible.
  if (script?.isConnected && document.body.contains(script)) return (inbox) => script.after(inbox);
  return (inbox) => document.body.append(inbox);
}

/** Reads `<script data-token-url="..." data-height="...">`. Null when the page starts it itself. */
export function inboxOptionsFromScript({ dataset }: HTMLScriptElement): InboxOptions | null {
  const { tokenUrl, target, height, color } = dataset;
  return tokenUrl ? { tokenUrl, target, height, color } : null;
}
