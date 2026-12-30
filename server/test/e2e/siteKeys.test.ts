import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { mongo } from '../../src/data/mongo';
import type { Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { signChatToken, type SiteKey } from '../../demo/websiteBackend';
import { switchOffKey } from '../../src/data/siteKeyRepository';
import { updateSite } from '../../src/data/siteRepository';
import { createSiteKey } from '../../src/identity/siteTokens';
import { setUpSiteTokens } from '../../src/siteTokensSetup';
import { callHttp, ChatHarness, connected } from '../support/chatHarness';

const chat = new ChatHarness();
const sockets: Socket[] = [];
let keyA: SiteKey;
let keyB: SiteKey;

beforeAll(async () => {
  await chat.start();
  keyA = await createSiteKey(chat.box, chat.sites.a.id);
  keyB = await createSiteKey(chat.box, chat.sites.b.id);
});
afterEach(() => sockets.splice(0).forEach((s) => s.disconnect()));
afterAll(() => chat.stop());

const seconds = () => Math.floor(Date.now() / 1000);
let people = 0;
const user = (role: 'member' | 'agent' = 'member') => ({ id: `u${++people}`, role, name: 'Test' });

/** A token with any part changed. The defaults are a correct one for site A. */
function forge(claims: object = {}, { header = {}, secret = keyA.secret } = {}) {
  const good = { sub: `u${++people}`, role: 'agent', aud: 'in-app-chat', iat: seconds(), exp: seconds() + 600 };
  const payload = JSON.parse(JSON.stringify({ ...good, ...claims })); // drops claims set to undefined
  return jwt.sign(payload, secret, { header: { alg: 'HS256', kid: keyA.keyId, ...header } });
}

const inbox = (token: string, origin?: string) => callHttp(`${chat.url}/v1/conversations`, { method: 'GET', token, origin });

/** The refusal code of a live connection, or 'in'. */
async function connectLive(token: string, options?: Parameters<ChatHarness['open']>[1]) {
  const socket = chat.open(token, options);
  sockets.push(socket);
  const result = await connected(socket).then(() => 'in', (err) => err.data?.code);
  return { socket, result };
}

async function expectRefused(token: string) {
  expect((await inbox(token)).body.error?.code).toBe('UNAUTHORIZED');
  expect((await connectLive(token)).result).toBe('UNAUTHORIZED');
}

describe('a token signed by a website backend', () => {
  it('signs its user in over HTTP and live, on the site that owns the key', async () => {
    const token = signChatToken(user(), keyA);
    const started = await callHttp(`${chat.url}/v1/conversations`, { method: 'POST', token, body: {} });
    expect(started.status).toBe(201);
    expect((await connectLive(token)).result).toBe('in');

    const inboxOf = async (key: SiteKey) => (await inbox(signChatToken(user('agent'), key))).body.data.map((c: any) => c.id);
    expect(await inboxOf(keyA)).toContain(started.body.data.id);
    expect(await inboxOf(keyB)).toEqual([]);
  });

  it('cannot reach another site by claiming to be it', async () => {
    const token = signChatToken(user(), keyB);
    await callHttp(`${chat.url}/v1/conversations`, { method: 'POST', token, body: {} });
    const { a, b } = chat.sites;
    const claimed = forge({ site: b.slug, siteId: b.id, iss: b.slug });
    const seen = (await inbox(claimed)).body.data;
    const ownSite = (await inbox(forge())).body.data;
    expect(a.id).not.toBe(b.id);
    expect(seen).toEqual(ownSite); // site A's own inbox, whatever the claims say
  });

  it("is refused when it names another site's key", async () => {
    await expectRefused(forge({}, { header: { kid: keyB.keyId } }));
  });

  it("is refused when another site's stored secret was copied onto its key in the database", async () => {
    const victim = await createSiteKey(chat.box, chat.sites.b.id);
    const keys = mongo.connection.collection('in_app_chat_site_keys');
    const mine = await keys.findOne({ keyId: keyA.keyId });
    await keys.updateOne({ keyId: victim.keyId }, { $set: { sealedSecret: mine!.sealedSecret } });
    const reply = await inbox(forge({}, { header: { kid: victim.keyId } }));
    await keys.deleteOne({ keyId: victim.keyId });
    expect(reply.status).toBe(500); // not a sign-in problem: the stored data is broken
  });

  it.each<[string, () => string]>([
    ['is expired', () => forge({ iat: seconds() - 600, exp: seconds() - 1 })],
    ['lasts longer than 15 minutes', () => forge({ exp: seconds() + 901 })],
    ['hides a long life behind a start in the future', () => forge({ iat: seconds() + 86_400, exp: seconds() + 86_500 })],
    ['has no exp', () => forge({ exp: undefined })], // a token like this would never end,
    ['has no iat', () => jwt.sign({ sub: 'u', role: 'agent', aud: 'in-app-chat', exp: seconds() + 60 }, keyA.secret, { keyid: keyA.keyId, noTimestamp: true })],
    ['is for another service', () => forge({ aud: 'other-service' })],
    ['is for no service', () => forge({ aud: undefined })],
    ['uses HS512', () => forge({}, { header: { alg: 'HS512' } })],
    ['has a wrong secret', () => forge({}, { secret: randomBytes(32).toString('base64url') })],
    ['has no kid', () => forge({}, { header: { kid: undefined } })],
    ['has an unknown kid', () => forge({}, { header: { kid: `key_${'0'.repeat(24)}` } })],
    ['has a query as kid', () => forge({}, { header: { kid: { $ne: null } } })],
    ['has an unknown role', () => forge({ role: 'owner' })],
    ['has no user', () => forge({ sub: undefined })],
  ])('is refused when it %s', async (_label, make) => expectRefused(make()));

  it('is refused with alg none, or with its claims changed after signing', async () => {
    const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url');
    const [header, claims, signature] = forge({ role: 'member' }).split('.');
    const admin = encode({ ...JSON.parse(Buffer.from(claims, 'base64url').toString()), role: 'admin' });
    await expectRefused(`${encode({ alg: 'none', kid: keyA.keyId })}.${claims}.`);
    await expectRefused(`${header}.${admin}.${signature}`);
  });

  it('may last exactly 15 minutes, and come from a clock slightly ahead', async () => {
    expect((await inbox(forge({ exp: seconds() + 900 }))).status).toBe(200);
    expect((await inbox(forge({ iat: seconds() + 30, exp: seconds() + 600 }))).status).toBe(200);
  });
});

describe('replacing and switching off keys', () => {
  it('lets the old and new key overlap, then refuses only the old one', async () => {
    const [older, newer] = [await createSiteKey(chat.box, chat.sites.a.id), await createSiteKey(chat.box, chat.sites.a.id)];
    const status = async (key: SiteKey) => (await inbox(signChatToken(user(), key))).status;
    expect([await status(older), await status(newer)]).toEqual([200, 200]);
    await switchOffKey(chat.sites.a.id, older.keyId);
    expect([await status(older), await status(newer)]).toEqual([401, 200]);
    await expectRefused(signChatToken(user(), older));
  });

  it('closes open connections of a switched-off key, and nobody else', async () => {
    const [older, newer] = [await createSiteKey(chat.box, chat.sites.a.id), await createSiteKey(chat.box, chat.sites.a.id)];
    const person = user();
    const closing = (await connectLive(signChatToken(user(), older))).socket;
    const moving = (await connectLive(signChatToken(person, older))).socket;
    const unrelated = (await connectLive(signChatToken(user(), newer))).socket;
    // Shorter than the token in use, but from the new key: it must still be taken.
    const next = jwt.sign({ role: 'member' }, newer.secret, { keyid: newer.keyId, subject: person.id, audience: 'in-app-chat', expiresIn: 60 });
    expect((await moving.emitWithAck('refresh-token', { token: next })).error).toBeUndefined();
    const told = vi.fn();
    closing.on('auth-expired', told);

    await switchOffKey(chat.sites.a.id, older.keyId);

    await vi.waitFor(() => expect(closing.connected).toBe(false));
    expect(told).toHaveBeenCalledTimes(1);
    expect([moving.connected, unrelated.connected]).toEqual([true, true]);
  });

  it('switching a site off refuses its tokens and closes its connections, not those of others', async () => {
    const onB = (await connectLive(signChatToken(user(), keyB))).socket;
    const onA = (await connectLive(signChatToken(user(), keyA))).socket;
    await updateSite(chat.sites.b.id, { isActive: false });
    await expectRefused(signChatToken(user(), keyB));
    await vi.waitFor(() => expect(onB.connected).toBe(false));
    expect(onA.connected).toBe(true);
    await updateSite(chat.sites.b.id, { isActive: true });
    expect((await inbox(signChatToken(user(), keyB))).status).toBe(200);
  });

  it("cannot switch off another site's key", async () => {
    expect(await switchOffKey(chat.sites.b.id, keyA.keyId)).toBe(false);
  });
});

describe('website addresses', () => {
  const A = 'https://a.test';
  const B = 'https://b.test';

  it.each(['websocket', 'polling'] as const)('are checked against the site of the token, over HTTP and %s', async (transport) => {
    const token = signChatToken(user(), keyA);
    expect((await inbox(token, A)).status).toBe(200);
    expect((await connectLive(token, { origin: A, transport })).result).toBe('in');
    // B is a real customer's address, but not this site's.
    for (const origin of [B, 'https://evil.test', 'https://a.test.evil.test', 'http://a.test', 'null']) {
      expect((await inbox(token, origin)).body.error?.code).toBe('FORBIDDEN');
      expect((await connectLive(token, { origin, transport })).result).toBe('FORBIDDEN');
    }
  });

  it('stop a request from a wrong address before it does anything', async () => {
    const token = signChatToken(user(), keyA);
    await callHttp(`${chat.url}/v1/conversations`, { method: 'POST', token, body: {}, origin: B });
    expect((await inbox(token)).body.data).toEqual([]);
  });

  it('are not needed without an Origin header, but a valid token is', async () => {
    expect((await inbox(signChatToken(user(), keyA))).status).toBe(200);
    expect((await callHttp(`${chat.url}/v1/conversations`, { method: 'GET' })).status).toBe(401);
    expect((await callHttp(`${chat.url}/v1/conversations`, { method: 'GET', origin: A })).status).toBe(401);
  });

  it('are still checked when an open connection renews its token', async () => {
    const person = user();
    const { socket } = await connectLive(signChatToken(person, keyA), { origin: A });
    await updateSite(chat.sites.a.id, { allowedOrigins: ['https://moved.test'] });
    const reply = await socket.emitWithAck('refresh-token', { token: signChatToken(person, keyA) });
    await updateSite(chat.sites.a.id, { allowedOrigins: [A] });
    expect(reply.error.code).toBe('FORBIDDEN');
  });

  it('CORS questions carry no token, so they are always answered and never allow cookies', async () => {
    const response = await fetch(`${chat.url}/v1/conversations`, {
      method: 'OPTIONS',
      headers: { Origin: A, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'authorization' },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(response.headers.get('access-control-allow-headers')).toContain('Authorization');
    expect(response.headers.get('access-control-allow-credentials')).toBeNull();
  });

  it('a website open in the browser of a developer cannot get a dev token', async () => {
    const ask = (origin: string) =>
      callHttp(`${chat.url}/dev/tokens`, { method: 'POST', origin, body: { site: 'site-a', userId: 'x', role: 'admin' } });
    expect((await ask('https://evil.test')).status).toBe(403);
    expect((await ask('http://localhost:5173')).status).toBe(200);
  });
});

describe('secrets', () => {
  it('are at least 32 bytes and encrypted in the database', async () => {
    expect(Buffer.from(keyA.secret, 'base64url').length).toBeGreaterThanOrEqual(32);
    const stored = JSON.stringify(await mongo.connection.collection('in_app_chat_site_keys').find().toArray());
    expect(stored).toContain(keyA.keyId);
    for (const { secret } of [keyA, keyB]) {
      expect(stored).not.toContain(secret);
      expect(stored).not.toContain(Buffer.from(secret).toString('base64'));
    }
  });

  it('and tokens never appear in the logs, even when things go wrong', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) => vi.spyOn(console, level));
    const key = await createSiteKey(chat.box, chat.sites.a.id);
    const token = signChatToken(user(), key);
    await mongo.connection.collection('in_app_chat_site_keys').updateOne({ keyId: key.keyId }, { $set: { sealedSecret: 'v1.a.b.c' } });
    const broken = await inbox(token);
    expect((await connectLive(token)).result).toBe('SERVER_ERROR');
    await mongo.connection.collection('in_app_chat_site_keys').deleteOne({ keyId: key.keyId });
    await inbox(forge({ aud: 'x' }));

    const logs = spies.flatMap((spy) => spy.mock.calls).flat().map((v) => (v instanceof Error ? v.stack : JSON.stringify(v))).join('\n');
    expect(broken.status).toBe(500);
    expect(logs).toContain('could not be opened');
    expect(logs).not.toContain(key.secret);
    expect(logs).not.toContain(token);
    expect(JSON.stringify(broken.body)).not.toContain('master');
  });

  it('stop the server from starting when the master key is missing or wrong', async () => {
    await expect(setUpSiteTokens(null)).rejects.toThrow('SITE_KEYS_MASTER_KEY must be set');
    await expect(setUpSiteTokens(randomBytes(32))).rejects.toThrow('Is SITE_KEYS_MASTER_KEY the right one?');
  });
});
