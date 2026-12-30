import type { GetToken } from './chat/tokens';

/** Where tokens and the chat come from. The same for the widget and the inbox. */
export type SourceOptions = {
  /** Returns a new token from the website's backend, or null when nobody is signed in. */
  getToken?: GetToken;
  /** Or: an address on the website that answers POST with `{ "token": "..." }`. */
  tokenUrl?: string;
  /** Only needed when the script is not loaded from the chat server. */
  serverUrl?: string;
};
type Source = { getToken: GetToken; serverUrl: string };

/** What a website can set. Everything except the way to get a token is optional. */
export type ChatOptions = SourceOptions & {
  title?: string;
  greeting?: string;
  /** Main color, such as "#043282". */
  color?: string;
  position?: 'left' | 'right';
};
export type Settings = Source & {
  title: string;
  greeting: string;
  color: string;
  position: 'left' | 'right';
};

const DEFAULT_COLOR = '#043282';
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const SIGNED_OUT_STATUSES = [401, 403];
const NO_CONTENT = 204;

export function readSettings(options: ChatOptions, scriptOrigin: string | null): Settings {
  const { title, greeting, color, position } = options;
  return {
    ...readSource(options, scriptOrigin),
    title: title || 'Chat with us',
    greeting: greeting || 'Hi! How can we help?',
    color: readColor(color),
    position: position === 'left' ? 'left' : 'right',
  };
}

export function readSource(options: SourceOptions, scriptOrigin: string | null): Source {
  const { getToken, tokenUrl } = options;
  const serverUrl = options.serverUrl ? new URL(options.serverUrl).origin : scriptOrigin;
  if (!serverUrl) throw new Error('serverUrl is missing');
  if (!getToken && !tokenUrl) throw new Error('Set data-token-url on the script tag, or pass getToken');
  return { getToken: getToken ?? (() => fetchToken(tokenUrl!)), serverUrl };
}

export function readColor(color = DEFAULT_COLOR): string {
  if (HEX_COLOR.test(color)) return color;
  console.warn(`[in-app-chat] "${color}" is not a color like ${DEFAULT_COLOR}`);
  return DEFAULT_COLOR;
}

/** Reads `<script data-token-url="..." data-title="...">`. Null when the page starts it itself. */
export function optionsFromScript({ dataset }: HTMLScriptElement): ChatOptions | null {
  const { tokenUrl, title, greeting, color, position } = dataset;
  return tokenUrl ? { tokenUrl, title, greeting, color, position: position as ChatOptions['position'] } : null;
}

async function fetchToken(url: string): Promise<string | null> {
  const headers = { Accept: 'application/json' };
  const response = await fetch(url, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers });
  if (SIGNED_OUT_STATUSES.includes(response.status) || response.status === NO_CONTENT) return null;
  if (!response.ok) throw new Error(`The website answered ${response.status} instead of a chat token`);
  return ((await response.json()) as { token?: string | null }).token ?? null;
}
