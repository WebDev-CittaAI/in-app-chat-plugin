import type { Identity } from '../identity/identity';
import type { ChatSocket } from '../live/siteChannel';
import type { SiteContext } from '../services/siteContext';

/** What a live connection is signed in with. A renewed token replaces `current`, never `ctx`. */
export type Session = { ctx: SiteContext; current: Identity };

type SocketData = { session?: Session };

export const sessionOf = (socket: { data: unknown }): Session | undefined => (socket.data as SocketData).session;

export function setSession(socket: ChatSocket, session: Session): void {
  (socket.data as SocketData).session = session;
}

export function endSession(socket: ChatSocket): void {
  socket.emit('auth-expired', { message: 'Your session has ended. Sign in again' });
  socket.disconnect(true);
}
