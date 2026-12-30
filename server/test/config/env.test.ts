import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/env';

const SECRET = 'x'.repeat(32);
const base = { MONGODB_URL: 'mongodb://127.0.0.1:1/x' };
const devAuth = { ...base, ENABLE_DEV_AUTH: 'true', DEV_AUTH_SECRET: SECRET };

describe('loadConfig', () => {
  it('has safe defaults: dev auth off, no browser origins', () => {
    expect(loadConfig(base)).toEqual({
      port: 4100, host: '0.0.0.0', mongoUrl: base.MONGODB_URL, clientOrigins: [], isProduction: false, devAuthSecret: null,
    });
  });

  it('refuses to start without a database address', () => {
    expect(() => loadConfig({})).toThrow('MONGODB_URL');
    expect(() => loadConfig({ MONGODB_URL: ' ' })).toThrow('MONGODB_URL is not set');
  });

  it('refuses a port that is not a port', () => {
    expect(() => loadConfig({ ...base, PORT: 'abc' })).toThrow('PORT');
  });

  it('reads origins separated by commas', () => {
    expect(loadConfig({ ...base, CLIENT_ORIGINS: 'https://a.test, https://b.test,' }).clientOrigins)
      .toEqual(['https://a.test', 'https://b.test']);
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
