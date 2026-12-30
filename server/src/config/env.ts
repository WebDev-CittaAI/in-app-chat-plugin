import { z } from 'zod';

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
  clientOrigins: string[];
  isProduction: boolean;
  /** Null unless the development token issuer was explicitly switched on. */
  devAuthSecret: string | null;
};

const EnvSchema = z.object({
  NODE_ENV: z.string().trim().toLowerCase().default(''),
  PORT: z.coerce.number().int().min(0).max(MAX_PORT).default(DEFAULT_PORT),
  HOST: z.string().trim().min(1).optional(),
  MONGODB_URL: z.string().trim().min(1, 'MONGODB_URL is not set'),
  CLIENT_ORIGINS: z.string().default(''),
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

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    throw new Error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  }
  const env = parsed.data;
  const devAuthSecret = readDevAuthSecret(env);
  return {
    port: env.PORT,
    host: env.HOST ?? (devAuthSecret ? LOOPBACK : ALL_INTERFACES),
    mongoUrl: env.MONGODB_URL,
    clientOrigins: env.CLIENT_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean),
    isProduction: /^prod(uction)?$/.test(env.NODE_ENV),
    devAuthSecret,
  };
}
