import { z } from 'zod';
import { parseMasterKey } from '../identity/secretBox';

const DEFAULT_PORT = 4100;
const MAX_PORT = 65_535;
const MIN_SECRET_LENGTH = 32;
const DEV_ENVIRONMENTS = ['development', 'test'];
const LOOPBACK = '127.0.0.1';
const ALL_INTERFACES = '0.0.0.0';

export type AppConfig = {
  port: number;
  /** Address to listen on. With dev auth on, only this computer can connect by default. */
  host: string;
  mongoUrl: string;
  isProduction: boolean;
  /** Whether sites may list http://localhost addresses. Never in production. */
  allowLocalOrigins: boolean;
  /** Encrypts the site secrets. Null only in development with dev auth instead. */
  masterKey: Buffer | null;
  /** Null unless the development token issuer was explicitly switched on. */
  devAuthSecret: string | null;
};

const EnvSchema = z.object({
  NODE_ENV: z.string().trim().toLowerCase().default(''),
  PORT: z.coerce.number().int().min(0).max(MAX_PORT).default(DEFAULT_PORT),
  HOST: z.string().trim().min(1).optional(),
  MONGODB_URL: z.string().trim().min(1, 'MONGODB_URL is not set'),
  SITE_KEYS_MASTER_KEY: z.string().trim().optional(),
  ENABLE_DEV_AUTH: z.string().optional(),
  DEV_AUTH_SECRET: z.string().optional(),
});

/**
 * The dev token issuer signs a token for ANY user of ANY site, so it is a full login bypass.
 * It needs an explicit opt-in AND an environment known to be a development one: an unset or
 * mistyped NODE_ENV stops the server instead of quietly leaving the bypass on.
 */
function readDevAuthSecret(env: z.output<typeof EnvSchema>): string | null {
  if (env.ENABLE_DEV_AUTH !== 'true') return null;
  if (!DEV_ENVIRONMENTS.includes(env.NODE_ENV)) {
    throw new Error('ENABLE_DEV_AUTH=true is only allowed when NODE_ENV is development or test');
  }
  if (!env.DEV_AUTH_SECRET || env.DEV_AUTH_SECRET.length < MIN_SECRET_LENGTH) {
    throw new Error(`DEV_AUTH_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
  }
  return env.DEV_AUTH_SECRET;
}

/** Empty counts as missing: `.env` files often have the name with nothing after it. */
const readMasterKey = (env: z.output<typeof EnvSchema>): Buffer | null =>
  env.SITE_KEYS_MASTER_KEY ? parseMasterKey(env.SITE_KEYS_MASTER_KEY) : null;

function parseEnv(source: NodeJS.ProcessEnv): z.output<typeof EnvSchema> {
  const parsed = EnvSchema.safeParse(source);
  if (parsed.success) return parsed.data;
  throw new Error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
}

/** What the command-line tool needs. */
export function loadToolConfig(source: NodeJS.ProcessEnv = process.env) {
  const env = parseEnv(source);
  return {
    mongoUrl: env.MONGODB_URL,
    masterKey: readMasterKey(env),
    allowLocalOrigins: DEV_ENVIRONMENTS.includes(env.NODE_ENV),
  };
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const env = parseEnv(source);
  const devAuthSecret = readDevAuthSecret(env);
  const masterKey = readMasterKey(env);
  if (!masterKey && !devAuthSecret) throw new Error('SITE_KEYS_MASTER_KEY is not set, so no website could sign in');
  return {
    port: env.PORT,
    host: env.HOST ?? (devAuthSecret ? LOOPBACK : ALL_INTERFACES),
    mongoUrl: env.MONGODB_URL,
    isProduction: /^prod(uction)?$/.test(env.NODE_ENV),
    allowLocalOrigins: DEV_ENVIRONMENTS.includes(env.NODE_ENV),
    masterKey,
    devAuthSecret,
  };
}
