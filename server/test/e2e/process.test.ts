import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import path from 'node:path';
import { describe, expect, inject, it } from 'vitest';

/** Starts the server the way a host would, as its own process with its own settings. */
const root = path.resolve(__dirname, '../..');
const SITE_KEYS_MASTER_KEY = randomBytes(32).toString('hex');
const DEV_AUTH = { ENABLE_DEV_AUTH: 'true', DEV_AUTH_SECRET: 'x'.repeat(32) };

function start(env: Record<string, string>) {
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: root,
    env: { PATH: process.env.PATH, DOTENV_CONFIG_PATH: '/dev/null', PORT: '0', ...env },
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => (output += chunk));
  const exited = once(child, 'exit').then(([code]) => code as number);
  const ready = async () => {
    for (;;) {
      const url = /ready at http:\/\/localhost:(\d+)/.exec(output)?.[1];
      if (url) return `http://127.0.0.1:${url}`;
      if (child.exitCode !== null) throw new Error(output);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };
  return { child, exited, ready, output: () => output };
}

const database = (name: string) => ({ MONGODB_URL: inject('mongoUrlTemplate').replace('DATABASE', name) });

describe('the server process', () => {
  it.each(['production', ''])('refuses to start with dev auth when NODE_ENV is "%s"', async (NODE_ENV) => {
    const server = start({ ...database('process-refused'), ...DEV_AUTH, NODE_ENV });
    expect(await server.exited).toBe(1);
    expect(server.output()).toContain('ENABLE_DEV_AUTH=true is only allowed');
  });

  it('refuses to start without a master key', async () => {
    const server = start({ ...database('process-no-key'), NODE_ENV: 'production' });
    expect(await server.exited).toBe(1);
    expect(server.output()).toContain('SITE_KEYS_MASTER_KEY is not set');
  });

  it('in production has no dev route, lets nobody in, and stops cleanly', async () => {
    const server = start({ ...database('process-production'), NODE_ENV: 'production', SITE_KEYS_MASTER_KEY });
    const url = await server.ready();
    expect((await fetch(`${url}/dev/tokens`, { method: 'POST' })).status).toBe(404);
    expect((await fetch(`${url}/v1/conversations`, { headers: { Authorization: 'Bearer x' } })).status).toBe(401);
    expect((await fetch(`${url}/health`)).headers.get('strict-transport-security')).toBeTruthy();
    server.child.kill('SIGTERM');
    expect(await server.exited).toBe(0);
  });

  it('in development gives out a token for a demo site', async () => {
    const server = start({ ...database('process-development'), ...DEV_AUTH, NODE_ENV: 'development' });
    const url = await server.ready();
    const response = await fetch(`${url}/dev/tokens`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ site: 'demo-shop', userId: 'asha', role: 'member' }),
    });
    const { data } = (await response.json()) as { data: { token: string } };
    const inbox = await fetch(`${url}/v1/conversations`, { headers: { Authorization: `Bearer ${data.token}` } });
    expect(inbox.status).toBe(200);
    server.child.kill('SIGINT');
    expect(await server.exited).toBe(0);
  });
});
