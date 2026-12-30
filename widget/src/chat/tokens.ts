import { ChatProblem } from './problem';

export type GetToken = () => Promise<string | null | undefined>;
type Held = { token: string; userId: string; renewAt: number };
type Options = {
  getToken: GetToken;
  onUserChanged: () => void;
  /** The widget is for customers and the inbox for staff. A mix-up is a mistake in the website. */
  isFor: 'customers' | 'staff';
};
type Claims = { sub: string; role: string; iat: number; exp: number };

const MS_PER_SECOND = 1000;
const RENEW_EARLY_MS = 60_000;
/** For very short tokens: renew halfway instead of a minute before the end. */
const LATEST_RENEW_SHARE = 0.5;
const ANSWER_WITHIN_MS = 15_000;

/**
 * Gets tokens from the website and keeps the current one in memory only. Everything the widget
 * shows belongs to the first person it was signed in as. If a later token is for somebody else,
 * nothing is requested with it: `onUserChanged` must start again from empty.
 */
export class TokenSource {
  userId: string | null = null;
  private held: Held | null = null;
  private request: Promise<Held> | null = null;

  constructor(private readonly options: Options) {}

  /** The current token, or a new one if it is about to end. */
  async get(): Promise<string> {
    if (this.held && Date.now() < this.held.renewAt) return this.held.token;
    return this.renew();
  }

  /** Everyone who asks at the same time shares one request to the website. */
  async renew(): Promise<string> {
    this.request ??= this.load().finally(() => (this.request = null));
    return (await this.request).token;
  }

  /** The server refused this token, so don't use it again. */
  forget(token: string): void {
    if (this.held?.token === token) this.held = null;
  }

  get msUntilRenewal(): number {
    return Math.max(0, (this.held?.renewAt ?? 0) - Date.now());
  }

  private async load(): Promise<Held> {
    const token = await withTimeout(this.options.getToken());
    if (!token) throw new ChatProblem('SIGNED_OUT', 'Nobody is signed in on the website');
    const { sub, role, iat, exp } = readClaims(token);
    const userId = sub.trim(); // as the server does
    if ((role === 'member') !== (this.options.isFor === 'customers')) {
      const expected = this.options.isFor === 'customers' ? 'customers (role "member")' : 'staff (role "agent" or "admin")';
      throw new ChatProblem('BAD_SETUP', `This is for ${expected}, not for role "${role}"`);
    }
    if (this.userId !== null && this.userId !== userId) {
      this.options.onUserChanged();
      throw new ChatProblem('USER_CHANGED', 'Somebody else is signed in now');
    }
    this.userId = userId;
    // Counted from now and not read from `exp`: this computer's clock may be wrong.
    const lifetime = (exp - iat) * MS_PER_SECOND;
    const renewAt = Date.now() + Math.max(lifetime - RENEW_EARLY_MS, lifetime * LATEST_RENEW_SHARE);
    this.held = { token, userId, renewAt };
    return this.held;
  }
}

/** Only to know whose messages are "mine" and when to renew. The server does the real check. */
function readClaims(token: string): Claims {
  try {
    const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as Claims;
    if (typeof claims.sub === 'string' && Number.isFinite(claims.exp - claims.iat)) return claims;
  } catch {
    // Explained below. The token itself must not end up in an error message.
  }
  throw new ChatProblem('BAD_SETUP', 'What the website returned is not a chat token');
}

function withTimeout<T>(work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new ChatProblem('OFFLINE', 'The website did not answer')), ANSWER_WITHIN_MS);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
