import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TokenSource, type GetToken } from '../../src/chat/tokens';
import { fakeToken } from '../support/fakeToken';

const tokensFrom = (getToken: GetToken, isFor: 'customers' | 'staff' = 'customers') =>
  new TokenSource({ getToken, onUserChanged: vi.fn(), isFor });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
const code = (work: Promise<unknown>) => work.then(() => 'ok', (err) => err.code);

it('keeps a token until a minute before it ends', async () => {
  const getToken = vi.fn(async () => fakeToken({ exp: Math.floor(Date.now() / 1000) + 600 }));
  const tokens = tokensFrom(getToken);
  await tokens.get();
  vi.advanceTimersByTime(8.9 * 60_000);
  await tokens.get();
  expect(getToken).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(0.2 * 60_000);
  await tokens.get();
  expect(getToken).toHaveBeenCalledTimes(2);
});

it('does not depend on the clock of this computer', async () => {
  const lastYear = Math.floor(Date.now() / 1000) - 365 * 86_400;
  const tokens = tokensFrom(async () => fakeToken({ iat: lastYear, exp: lastYear + 600 }));
  await tokens.get();
  expect(tokens.msUntilRenewal).toBe(9 * 60_000);
});

it('asks once when several parts need a token at the same time', async () => {
  const getToken = vi.fn(async () => fakeToken());
  const tokens = tokensFrom(getToken);
  await Promise.all([tokens.get(), tokens.get(), tokens.renew()]);
  expect(getToken).toHaveBeenCalledTimes(1);
});

it('replaces a token the server refused', async () => {
  const getToken = vi.fn(async () => fakeToken());
  const tokens = tokensFrom(getToken);
  tokens.forget(await tokens.get());
  await tokens.get();
  expect(getToken).toHaveBeenCalledTimes(2);
});

it('never hands out a token of another person', async () => {
  let sub = 'asha';
  const onUserChanged = vi.fn();
  const tokens = new TokenSource({ getToken: async () => fakeToken({ sub }), onUserChanged, isFor: 'customers' });
  await tokens.get();
  sub = 'bela';
  expect(await code(tokens.renew())).toBe('USER_CHANGED');
  expect(onUserChanged).toHaveBeenCalledTimes(1);
  expect(tokens.userId).toBe('asha');
});

it.each([
  ['nobody signed in', null, 'SIGNED_OUT'],
  ['not a token', 'hello', 'BAD_SETUP'],
  ['no user in it', fakeToken({ sub: undefined }), 'BAD_SETUP'],
  ['an agent', fakeToken({ role: 'agent' }), 'BAD_SETUP'],
])('explains %s', async (_label, token, expected) => {
  expect(await code(tokensFrom(async () => token).get())).toBe(expected);
});

it('reads names in every alphabet', async () => {
  const tokens = tokensFrom(async () => fakeToken({ sub: ' आशा ' }));
  await tokens.get();
  expect(tokens.userId).toBe('आशा');
});

it('gives up on a website that does not answer', async () => {
  const result = code(tokensFrom(() => new Promise(() => undefined)).get());
  await vi.advanceTimersByTimeAsync(15_000);
  expect(await result).toBe('OFFLINE');
});

it('the inbox takes agents and admins, and refuses customers', async () => {
  const signIn = (role: string) => tokensFrom(async () => fakeToken({ role }), 'staff').get();
  await expect(signIn('agent')).resolves.toBeTruthy();
  await expect(signIn('admin')).resolves.toBeTruthy();
  await expect(signIn('member')).rejects.toMatchObject({ code: 'BAD_SETUP' });
});
