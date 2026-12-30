import cors, { type CorsOptions } from 'cors';
import express, { type Express, type RequestHandler } from 'express';
import { Server } from 'socket.io';
import { MAX_PAYLOAD_BYTES } from './config/limits';
import { conversationRoutes } from './http/conversationRoutes';
import { jsonErrorHandler, notFound } from './http/errorHandler';
import { serveScript } from './http/scriptRoute';
import { securityHeaders } from './http/securityHeaders';
import { PresenceTracker } from './live/presence';
import { RateLimiter } from './live/rateLimiter';
import type { ChatServer as LiveServer } from './live/siteChannel';
import type { SignInRules } from './services/signIn';
import { registerSockets } from './socket/registerSockets';

const PREFLIGHT_CACHE_SECONDS = 600;
const CORS_RULES = {
  methods: ['GET', 'POST', 'PUT'],
  allowedHeaders: ['Authorization', 'Content-Type'],
  exposedHeaders: ['Retry-After'],
  maxAge: PREFLIGHT_CACHE_SECONDS,
};
const SCRIPTS = ['widget.js', 'inbox.js'] as const;

type Options = {
  signInRules: SignInRules;
  /** Which other addresses may read replies. */
  cors: Pick<CorsOptions, 'origin' | 'credentials'>;
  hasHsts: boolean;
  /** Where the live connections are, when it is not Socket.IO's usual place. */
  socketPath?: string;
  /** Extra routes, added before the "not found" answer. */
  addRoutes?: (app: Express) => void;
};

export type ChatApp = { app: Express; io: LiveServer; stop(): void };

const parseJson = express.json({ limit: MAX_PAYLOAD_BYTES });
/** Inside a website's backend, the website may have read the body already. */
const readJson: RequestHandler = (req, res, next) => (req.readableEnded ? next() : parseJson(req, res, next));

/** The whole chat, not yet connected to an HTTP server. */
export function createChatApp({ signInRules, hasHsts, socketPath, addRoutes, ...options }: Options): ChatApp {
  const corsRules = { ...CORS_RULES, ...options.cors };
  // Socket.IO's own "connection state recovery" stays off: it hands back rooms and missed events
  // before the new token is checked. Clients catch up with GET .../messages?after= instead.
  const io: LiveServer = new Server({
    cors: corsRules,
    maxHttpBufferSize: MAX_PAYLOAD_BYTES,
    serveClient: false,
    ...(socketPath && { path: socketPath }),
  });
  const runtime = { io, signInRules, presence: new PresenceTracker(), rateLimiter: new RateLimiter() };
  registerSockets(runtime);

  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders({ hsts: hasHsts }));
  app.use(cors(corsRules));
  app.use(readJson);
  app.get('/health', (_req, res) => void res.json({ data: { status: 'ok' } }));
  for (const name of SCRIPTS) app.get(`/${name}`, serveScript(name));
  app.use('/v1/conversations', conversationRoutes(runtime));
  addRoutes?.(app);
  app.use(notFound);
  app.use(jsonErrorHandler);
  return { app, io, stop: () => runtime.rateLimiter.stop() };
}
