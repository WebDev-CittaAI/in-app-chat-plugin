import type { ChatServer, ChatSocket } from '../live/siteChannel';
import { announcePresence } from '../services/announcePresence';
import { deliverWaitingMessages } from '../services/receipts';
import { createSiteContext, type Runtime, type SiteContext } from '../services/siteContext';
import { isStaff } from '../identity/roles';
import { ChatError, toWireError } from '../utils/chatError';
import { registerConversationHandlers, registerMessageHandlers } from './chatHandlers';
import { registerSessionHandlers } from './sessionHandlers';

type SocketData = { ctx?: SiteContext };

/** Checks the token before the connection is accepted. The refusal's code is in `err.data`. */
export function registerSockets(runtime: Runtime): void {
  const io: ChatServer = runtime.io;
  io.use((socket, next) => {
    admit(runtime, socket).then(
      () => next(),
      (err) => {
        const error = toWireError(err);
        if (error.code === 'SERVER_ERROR') console.error('[ws] could not check a token', err);
        next(Object.assign(new Error(error.message), { data: error }));
      },
    );
  });
  io.on('connection', (socket) => connect(runtime, socket));
}

async function admit(runtime: Runtime, socket: ChatSocket): Promise<void> {
  const token: unknown = socket.handshake.auth.token;
  const identity = typeof token === 'string' ? await runtime.verifier.verify(token) : null;
  if (!identity) throw new ChatError('UNAUTHORIZED', 'Sign in again');
  const ctx = createSiteContext(runtime, identity);
  ctx.limit('connect');
  (socket.data as SocketData).ctx = ctx;
}

function connect(runtime: Runtime, socket: ChatSocket): void {
  const { ctx } = socket.data as SocketData;
  if (!ctx) return void socket.disconnect(true);
  const { me } = ctx;
  const connection = { socket, ctx };

  // Listeners first and without waiting, so nothing the client sends early is lost.
  registerSessionHandlers(connection, runtime.verifier);
  registerConversationHandlers(connection);
  registerMessageHandlers(connection);
  inBackground('join rooms', ctx.channel.joinPersonal(socket, { userId: me.userId, isStaff: isStaff(me.role) }));

  // Only the first tab and the last tab matter to other people.
  if (runtime.presence.connect(me, socket.id)) {
    inBackground('announce online', announcePresence(ctx));
    inBackground('deliver waiting messages', deliverWaitingMessages(ctx));
  }
  socket.on('disconnect', () => {
    if (runtime.presence.disconnect(me, socket.id)) inBackground('announce offline', announcePresence(ctx));
  });
}

function inBackground(what: string, work: Promise<unknown>): void {
  work.catch((err) => console.error(`[ws] ${what} failed:`, err));
}
