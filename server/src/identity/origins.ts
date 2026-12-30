/**
 * Website addresses ("origins"): scheme, host and port, such as `https://shop.example.com`. They
 * are always compared whole. There are no wildcards and no "ends with" checks.
 */
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

export function isLocalOrigin(origin: string): boolean {
  const url = URL.canParse(origin) ? new URL(origin) : null;
  return url !== null && url.origin === origin && url.protocol === 'http:' && LOCAL_HOSTS.includes(url.hostname);
}

/** The address, if it is written exactly the way a browser sends it. Throws with the reason if not. */
export function parseOrigin(text: string, { allowLocal }: { allowLocal: boolean }): string {
  if (text.includes('*')) throw new Error(`"${text}": wildcards are not allowed. List each address`);
  if (!URL.canParse(text)) throw new Error(`"${text}" is not a web address. Example: https://shop.example.com`);
  const { origin, protocol } = new URL(text);
  if (isLocalOrigin(origin) && !allowLocal) {
    throw new Error(`"${text}": localhost is only allowed when NODE_ENV is development or test`);
  }
  if (protocol !== 'https:' && !isLocalOrigin(origin)) throw new Error(`"${text}" must start with https://`);
  if (origin !== text) throw new Error(`"${text}" has extra or different parts. Write it as ${origin}`);
  return origin;
}

type OriginCheck = { allowed: readonly string[]; allowLocal: boolean };

/**
 * Whether a request may use a site's token from this address. Browsers always say where a
 * cross-site request or live connection comes from, and a page can't change that. No address
 * means it is not such a request, for example the website's own backend: the valid token is
 * enough, because a program outside a browser could claim any address anyway.
 */
export function isOriginAllowed(origin: string | undefined, { allowed, allowLocal }: OriginCheck): boolean {
  if (origin === undefined) return true;
  return allowed.includes(origin) && (allowLocal || !isLocalOrigin(origin));
}
