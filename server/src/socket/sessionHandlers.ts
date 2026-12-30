import type { Identity, IdentityVerifier } from '../identity/identity';
import { ChatError } from '../utils/chatError';
import { RefreshTokenSchema } from '../utils/schemas';
import { onEvent, type Connection } from './onEvent';
import { SessionExpiry } from './sessionExpiry';

const isSamePerson = (a: Identity, b: Identity): boolean =>
  a.siteId === b.siteId && a.userId === b.userId && a.role === b.role;

/**
 * Ends the connection when its token runs out, unless the client sends a newer one first. A new
 * token can only extend this session: it can't change the site, the person or their role.
 */
export function registerSessionHandlers(connection: Connection, verifier: IdentityVerifier): void {
  const { socket, ctx } = connection;
  const expiry = new SessionExpiry(ctx.me.expiresAt, () => {
    socket.emit('auth-expired', { message: 'Your session has ended. Sign in again' });
    socket.disconnect(true);
  });
  socket.on('disconnect', () => expiry.stop());

  onEvent(connection, { name: 'refresh-token', rule: 'refreshToken', schema: RefreshTokenSchema }, async ({ token }) => {
    const next = await verifier.verify(token);
    if (!next || !isSamePerson(next, ctx.me)) throw new ChatError('UNAUTHORIZED', 'Invalid token');
    // An older token must not shorten the session, and a closed socket must not get a new timer.
    if (socket.connected && next.expiresAt > expiry.current) expiry.extend(next.expiresAt);
    return { expiresAt: expiry.current };
  });
}
