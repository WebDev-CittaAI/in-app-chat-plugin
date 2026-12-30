import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Connection } from '../../src/chat/connection';
import { TokenSource } from '../../src/chat/tokens';
import { FakeSocket } from '../support/fakeServer';
import { fakeToken } from '../support/fakeToken';

let socket: FakeSocket;
vi.mock('socket.io-client', () => ({ io: () => socket }));

const LONG = 11 * 60_000;
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0);
  vi.spyOn(console, 'error').mockReturnValue(undefined);
  vi.spyOn(console, 'warn').mockReturnValue(undefined);
  socket = new FakeSocket();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup(getToken: () => Promise<string | null> = async () => fakeToken({ jti: Math.floor(Date.now()) })) {
  const states: string[] = [];
  const asked = vi.fn(getToken);
  const tokens = new TokenSource({ getToken: asked, onUserChanged: vi.fn(), isFor: 'customers' });
  const connection = new Connection({ serverUrl: 'https://chat.test', tokens, onState: (state) => states.push(state) });
  return { connection, states, asked };
}

it('connects again after a break, waiting longer each time', async () => {
  const { connection, states } = setup();
  await connection.connect();
  socket.refusals.push(undefined, undefined);
  socket.disconnect();
  expect(states).toEqual(['connecting', 'online', 'offline']);
  await vi.advanceTimersByTimeAsync(1000);
  expect(socket.attempts).toBe(2);
  await vi.advanceTimersByTimeAsync(1000);
  expect(socket.attempts).toBe(3);
  await vi.advanceTimersByTimeAsync(1900);
  expect(socket.attempts).toBe(3);
  await vi.advanceTimersByTimeAsync(200);
  expect(states.at(-1)).toBe('online');
});

it('renews the token on the same connection before it ends', async () => {
  const { connection, asked } = setup();
  await connection.connect();
  await vi.advanceTimersByTimeAsync(LONG);
  expect(asked).toHaveBeenCalledTimes(2);
  expect(socket.payloads('refresh-token')).toHaveLength(1);
  expect(socket.attempts).toBe(1);
});

it('tries renewing again when it fails', async () => {
  const { connection } = setup();
  await connection.connect();
  socket.answers['refresh-token'] = () => ({ error: { code: 'SERVER_ERROR', message: 'No' } });
  await vi.advanceTimersByTimeAsync(9 * 60_000 + 25_000);
  expect(socket.payloads('refresh-token')).toHaveLength(3);
});

it('gets a new token when the server refuses the old one', async () => {
  const { connection, asked } = setup();
  socket.refusals.push({ code: 'UNAUTHORIZED', message: 'Sign in again' });
  await connection.connect();
  await vi.advanceTimersByTimeAsync(1000);
  expect(asked).toHaveBeenCalledTimes(2);
  expect(connection.isOnline).toBe(true);
});

it('stops when this website is not allowed, and tells the developer', async () => {
  const { connection, states } = setup();
  socket.refusals.push({ code: 'FORBIDDEN', message: 'This website address is not allowed' });
  await connection.connect();
  await vi.advanceTimersByTimeAsync(LONG);
  expect([states.at(-1), socket.attempts]).toEqual(['stopped', 1]);
  expect(console.error).toHaveBeenCalledWith(expect.stringContaining('not allowed'));
});

it('does not connect while nobody is signed in, and does when asked again', async () => {
  let token: string | null = null;
  const { connection, states } = setup(async () => token);
  await connection.connect();
  await vi.advanceTimersByTimeAsync(LONG);
  expect([states.at(-1), socket.attempts]).toEqual(['signed-out', 0]);
  token = fakeToken();
  await connection.connect();
  expect(connection.isOnline).toBe(true);
});

it('waits as long as the server asks', async () => {
  const { connection } = setup();
  socket.refusals.push({ code: 'RATE_LIMITED', message: 'Slow down', retryAfterMs: 7000 });
  await connection.connect();
  await vi.advanceTimersByTimeAsync(6900);
  expect(socket.attempts).toBe(1);
  await vi.advanceTimersByTimeAsync(200);
  expect(connection.isOnline).toBe(true);
});

it('does nothing more after it is stopped', async () => {
  const { connection, asked } = setup();
  await connection.connect();
  connection.stop();
  await connection.connect();
  await vi.advanceTimersByTimeAsync(LONG);
  expect([socket.connected, socket.attempts, asked.mock.calls.length]).toEqual([false, 1, 1]);
});

it('fails a request at once while offline', async () => {
  await expect(setup().connection.request('x', {})).rejects.toMatchObject({ code: 'OFFLINE' });
});
