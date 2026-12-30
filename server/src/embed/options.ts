import type { Server as HttpServer } from 'node:http';
import type { Server as HttpsServer } from 'node:https';
import { z } from 'zod';
import { SITE_SLUG_PATTERN } from '../data/siteModel';
import { parseOrigin } from '../identity/origins';
import type { GetUser } from './tokenRoute';

/** The website's Express app. Any version works: only `use` is needed. */
export type WebsiteApp = { use(path: string, handler: (req: any, res: any) => void): unknown };

export type AddChatOptions<R = any> = {
  app: WebsiteApp;
  /** The HTTP server the app runs on: `http.createServer(app)`, or what `app.listen()` returns. */
  server: HttpServer | HttpsServer;
  /**
   * The website's own MongoDB. The chat only uses collections that start with `in_app_chat_`.
   * `undefined` is allowed here only so that `process.env.X` fits: it stops the start with a clear message.
   */
  mongoUrl: string | undefined;
  /** Who is signed in, from the website's own login. Null for nobody. */
  getUser: GetUser<R>;
  /** Where the chat lives on the website. "/chat" if left out. */
  path?: string;
  /** Other addresses whose pages show the chat, when the pages are not served by this backend. */
  allowedOrigins?: string[];
  /** Only needed when several websites share one database. Each then needs its own name. */
  website?: string;
};

const DEFAULT_PATH = '/chat';
const DEFAULT_WEBSITE = 'website';

const isFunction = (value: unknown): boolean => typeof value === 'function';
const has = (method: string) => (value: unknown) => isFunction((value as Record<string, unknown> | null | undefined)?.[method]);

const originSchema = z.string().transform((text, ctx) => {
  try {
    return parseOrigin(text, { allowLocal: process.env.NODE_ENV !== 'production' });
  } catch (err) {
    ctx.addIssue({ code: 'custom', message: (err as Error).message });
    return z.NEVER;
  }
});

const OptionsSchema = z.object({
  app: z.custom<AddChatOptions['app']>(has('use'), 'must be your Express app'),
  server: z.custom<AddChatOptions['server']>(has('listen'), 'must be the HTTP server, from http.createServer(app) or app.listen()'),
  mongoUrl: z.string('is missing. Is the environment variable set?').regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),
  getUser: z.custom<GetUser>(isFunction, 'must be a function'),
  path: z.string().regex(/^(\/[\w-]+)+$/, 'must look like "/chat"').default(DEFAULT_PATH),
  allowedOrigins: z.array(originSchema).default([]),
  website: z.string().regex(SITE_SLUG_PATTERN, 'may only have a-z, 0-9 and "-"').default(DEFAULT_WEBSITE),
});

/** Throws at once, so a mistake shows when the website starts. Never repeats the database address. */
export function readOptions(options: AddChatOptions): z.output<typeof OptionsSchema> {
  const { data, error } = OptionsSchema.safeParse(options ?? {});
  if (data) return data;
  throw new Error(`addChat: ${error.issues.map((i) => `"${i.path.join('.')}" ${i.message}`).join('; ')}`);
}
