import type { Request, RequestHandler } from 'express';
import { ChatError } from '../utils/chatError';
import type { OwnTokens } from './ownTokens';
import { toChatUser, type WebsiteUser } from './websiteUser';

export type GetUser<R = Request> = (req: R) => WebsiteUser | null | undefined | Promise<WebsiteUser | null | undefined>;
type Options = { getUser: GetUser; tokens: OwnTokens; allowedOrigins: readonly string[] };

/**
 * Whether the page that asks belongs to the website. The login cookie comes along by itself, so
 * without this another website could ask for a token in its visitor's name.
 */
function isOwnPage({ headers }: Request, allowedOrigins: readonly string[]): boolean {
  const { origin, host } = headers;
  if (origin === undefined || allowedOrigins.includes(origin)) return true;
  // Set by the browser itself. It also works behind a proxy that changes the host.
  if (headers['sec-fetch-site']) return headers['sec-fetch-site'] === 'same-origin';
  return URL.canParse(origin) && new URL(origin).host === host;
}

/** Asks the website who is signed in, and gives that person a short-lived chat token. */
export function tokenRoute({ getUser, tokens, allowedOrigins }: Options): RequestHandler {
  return (req, res, next) => {
    const answer = async (): Promise<void> => {
      if (!isOwnPage(req, allowedOrigins)) {
        throw new ChatError('FORBIDDEN', 'This website address is not allowed to use this chat');
      }
      const user = await getUser(req);
      if (!user) throw new ChatError('UNAUTHORIZED', 'Nobody is signed in');
      res.setHeader('Cache-Control', 'no-store');
      res.json({ token: tokens.issue(toChatUser(user), req.headers.origin ?? null) });
    };
    answer().catch(next);
  };
}
