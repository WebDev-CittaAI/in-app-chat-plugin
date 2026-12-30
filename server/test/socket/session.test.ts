import type { Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ChatHarness } from '../support/chatHarness';

const chat = new ChatHarness();
beforeAll(() => chat.start());
afterAll(() => chat.stop());

const refusal = (socket: Socket) =>
  new Promise<any>((resolve, reject) => {
    socket.once('connect_error', resolve);
    socket.once('connect', () => reject(new Error('was let in')));
  });

describe('connecting', () => {
  it.each([undefined, null, '', 'garbage', { $ne: null }, 42])('is refused with %o as the token', async (token) => {
    expect((await refusal(chat.open(token))).data).toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('is refused with an expired token', async () => {
    const token = chat.tokens.issue({ site: 'site-a', userId: 'late', role: 'member' }, -1);
    expect((await refusal(chat.open(token))).data.code).toBe('UNAUTHORIZED');
  });

  it('gets an answer when the token check itself breaks, without details', async () => {
    const verify = vi.spyOn(chat.tokens, 'verify').mockRejectedValueOnce(new Error('database details'));
    const error = await refusal(chat.open('any'));
    verify.mockRestore();
    expect(error.data.code).toBe('SERVER_ERROR');
    expect(error.message).not.toContain('database');
  });

  it('is limited per person', async () => {
    const token = chat.tokens.issue({ site: 'site-a', userId: 'reconnector', role: 'member' });
    const sockets = Array.from({ length: 35 }, () => chat.open(token));
    const outcomes = await Promise.all(sockets.map((s) => refusal(s).then((e) => e.data.code, () => 'in')));
    sockets.forEach((s) => s.disconnect());
    expect(outcomes.filter((o) => o === 'in')).toHaveLength(30);
    expect(outcomes).toContain('RATE_LIMITED');
  });
});

describe('when the token runs out', () => {
  it('the person is told and disconnected', async () => {
    const real = chat.tokens.verify.bind(chat.tokens);
    const oneSecondOfGraceLeft = Date.now() / 1000 - 59;
    const verify = vi.spyOn(chat.tokens, 'verify').mockImplementationOnce(async (token) => {
      const identity = await real(token);
      return identity && { ...identity, expiresAt: oneSecondOfGraceLeft };
    });
    const user = await chat.connect('site-a', 'member', 'expiring');
    verify.mockRestore();
    await user.waitFor('auth-expired');
    await vi.waitFor(() => expect(user.socket.connected).toBe(false));
  });
});

describe('refresh-token', () => {
  const issue = (extra: object, seconds?: number) =>
    chat.tokens.issue({ site: 'site-a', userId: 'refresher', role: 'member', ...extra }, seconds);

  it('extends the session, and an older token never shortens it', async () => {
    const user = await chat.connect('site-a', 'member', 'refresher', 60);
    const longer = await user.emit('refresh-token', { token: issue({}, 600) });
    const older = await user.emit('refresh-token', { token: issue({}, 30) });
    expect(longer.data.expiresAt).toBeGreaterThan(Date.now() / 1000 + 500);
    expect(older.data.expiresAt).toBe(longer.data.expiresAt);
  });

  it.each([
    ['another site', { site: 'site-b' }],
    ['another person', { userId: 'someone-else' }],
    ['another role', { role: 'admin' }],
  ])('refuses a token for %s', async (_label, extra) => {
    const user = await chat.connect('site-a', 'member', 'refresher');
    expect((await user.emit('refresh-token', { token: issue(extra) })).error?.code).toBe('UNAUTHORIZED');
  });
});
