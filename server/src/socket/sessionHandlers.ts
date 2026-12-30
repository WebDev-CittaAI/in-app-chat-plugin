import type { Identity } from '../identity/identity';
import { signIn, type SignInRules } from '../services/signIn';
import { ChatError } from '../utils/chatError';
import { RefreshTokenSchema } from '../utils/schemas';
import { onEvent, type Connection } from './onEvent';
import { endSession, type Session } from './session';
import { SessionExpiry } from './sessionExpiry';

const isSamePerson = (a: Identity, b: Identity): boolean =>
  a.siteId === b.siteId && a.userId === b.userId && a.role === b.role;

/**
 * Ends the connection when its token runs out, unless the client sends a newer one first. A new
 * token can only extend this session: it can't change the site, the person or their role.
 */
export function registerSessionHandlers(connection: Connection, session: Session, rules: SignInRules): void {
  const { socket, ctx } = connection;
  const expiry = new SessionExpiry(ctx.me.expiresAt, () => endSession(socket));
  socket.on('disconnect', () => expiry.stop());

  onEvent(connection, { name: 'refresh-token', rule: 'refreshToken', schema: RefreshTokenSchema }, async ({ token }) => {
    const next = await signIn(rules, { token, origin: socket.handshake.headers.origin });
    if (!isSamePerson(next, ctx.me)) throw new ChatError('UNAUTHORIZED', 'Invalid token');
    // An older token must not shorten the session, but one from another key is always taken: the
    // site may be about to switch the old key off. A closed socket must not get a new timer.
    const isBetter = next.expiresAt > expiry.current || next.keyId !== session.current.keyId;
    if (socket.connected && isBetter) {
      session.current = next;
      expiry.extend(next.expiresAt);
    }
    return { expiresAt: expiry.current };
  });
}
