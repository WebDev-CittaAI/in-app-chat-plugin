import { describe, expect, it } from 'vitest';
import { loadConfig, loadToolConfig } from '../../src/config/env';

const SECRET = 'x'.repeat(32);
const MASTER_KEY = Buffer.from(Array.from({ length: 32 }, (_, i) => i * 7)).toString('hex');
const base = { MONGODB_URL: 'mongodb://127.0.0.1:1/x', SITE_KEYS_MASTER_KEY: MASTER_KEY };
const devAuth = { ...base, ENABLE_DEV_AUTH: 'true', DEV_AUTH_SECRET: SECRET };

describe('loadConfig', () => {
  it('has safe defaults: dev auth off, no localhost addresses', () => {
    expect(loadConfig(base)).toEqual({
      port: 4100, host: '0.0.0.0', mongoUrl: base.MONGODB_URL, isProduction: false,
      allowLocalOrigins: false, masterKey: Buffer.from(MASTER_KEY, 'hex'), devAuthSecret: null,
    });
  });

  it('refuses to start without a database address', () => {
    expect(() => loadConfig({})).toThrow('MONGODB_URL');
    expect(() => loadConfig({ MONGODB_URL: ' ' })).toThrow('MONGODB_URL is not set');
  });

  it('refuses a port that is not a port', () => {
    expect(() => loadConfig({ ...base, PORT: 'abc' })).toThrow('PORT');
  });

  it.each([undefined, '', '  '])('refuses to start with no master key (%o)', (SITE_KEYS_MASTER_KEY) => {
    expect(() => loadConfig({ ...base, SITE_KEYS_MASTER_KEY })).toThrow('SITE_KEYS_MASTER_KEY is not set');
  });

  it.each([['too short', 'ab'.repeat(16)], ['not hex', 'z'.repeat(64)], ['all zeros', '0'.repeat(64)], ['a pattern', '0123456789abcdef'.repeat(4)]])(
    'refuses a weak master key (%s), without repeating it', (_label, weak) => {
      const start = () => loadConfig({ ...devAuth, NODE_ENV: 'development', SITE_KEYS_MASTER_KEY: weak });
      expect(start).toThrow('SITE_KEYS_MASTER_KEY');
      expect(start).not.toThrow(weak);
    });

  it('needs no master key in development with dev auth', () => {
    const config = loadConfig({ ...devAuth, NODE_ENV: 'development', SITE_KEYS_MASTER_KEY: '' });
    expect(config).toMatchObject({ masterKey: null, allowLocalOrigins: true });
  });

  it('lets the command-line tool run without a master key, and never allows localhost in production', () => {
    const { MONGODB_URL } = base;
    expect(loadToolConfig({ MONGODB_URL, NODE_ENV: 'production' }))
      .toEqual({ mongoUrl: MONGODB_URL, masterKey: null, allowLocalOrigins: false });
  });

  it.each(['production', 'Production', 'prod', 'staging', '', undefined])(
    'refuses to start with dev auth when NODE_ENV is %o', (NODE_ENV) => {
      expect(() => loadConfig({ ...devAuth, NODE_ENV })).toThrow('ENABLE_DEV_AUTH');
    });

  it('allows dev auth in development, on this computer only', () => {
    expect(loadConfig({ ...devAuth, NODE_ENV: 'development' })).toMatchObject({ devAuthSecret: SECRET, host: '127.0.0.1' });
  });

  it('keeps dev auth off unless it is exactly "true"', () => {
    expect(loadConfig({ ...devAuth, ENABLE_DEV_AUTH: '1', NODE_ENV: 'development' }).devAuthSecret).toBeNull();
  });

  it('refuses a missing or short dev secret', () => {
    expect(() => loadConfig({ ...devAuth, NODE_ENV: 'test', DEV_AUTH_SECRET: 'short' })).toThrow('at least 32');
    expect(() => loadConfig({ ...devAuth, NODE_ENV: 'test', DEV_AUTH_SECRET: undefined })).toThrow('at least 32');
  });

  it('recognises production', () => {
    expect(loadConfig({ ...base, NODE_ENV: 'production' }).isProduction).toBe(true);
  });
});
