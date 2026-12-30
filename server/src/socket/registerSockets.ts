import type { ChatServer, ChatSocket } from '../live/siteChannel';
import { announcePresence } from '../services/announcePresence';
import { deliverWaitingMessages } from '../services/receipts';
import { signIn } from '../services/signIn';
import { createSiteContext, type Runtime } from '../services/siteContext';
import { isStaff } from '../identity/roles';
import { ChatError, toWireError } from '../utils/chatError';
import { registerConversationHandlers, registerMessageHandlers } from './chatHandlers';
import { sessionOf, setSession } from './session';
import { registerSessionHandlers } from './sessionHandlers';

/** Checks the token before the connection is accepted. The refusal's code is in `err.data`. */
export function registerSockets(runtime: Runtime): void {
  const io: ChatServer = runtime.io;
  io.use((socket, next) => {
    admit(runtime, socket).then(
      () => next(),
      (err) => {
        const error = toWireError(err);
        if (error.code === 'SERVER_ERROR' && !(err instanceof ChatError)) console.error('[ws] could not check a token', err);
        next(Object.assign(new Error(error.message), { data: error }));
      },
    );
  });
  io.on('connection', (socket) => connect(runtime, socket));
}

async function admit(runtime: Runtime, socket: ChatSocket): Promise<void> {
  const token: unknown = socket.handshake.auth.token;
  // Browsers send their address with a direct WebSocket too. CORS does not cover those, this does.
  const { origin } = socket.handshake.headers;
  const identity = await signIn(runtime.signInRules, { token: typeof token === 'string' ? token : undefined, origin });
  const ctx = createSiteContext(runtime, identity);
  ctx.limit('connect');
  setSession(socket, { ctx, current: identity });
}

function connect(runtime: Runtime, socket: ChatSocket): void {
  const session = sessionOf(socket);
  if (!session) return void socket.disconnect(true);
  const { ctx } = session;
  const { me } = ctx;
  const connection = { socket, ctx };

  // Listeners first and without waiting, so nothing the client sends early is lost.
  registerSessionHandlers(connection, session, runtime.signInRules);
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
