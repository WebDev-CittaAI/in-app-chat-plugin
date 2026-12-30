import { randomUUID } from 'node:crypto';
import express, { type Express, type RequestHandler } from 'express';
// @ts-expect-error The same package under a second name, so there are no types for it.
import express5 from 'express5';
import mongoose from 'mongoose';
import { Server } from 'socket.io';
import { io, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { addChat } from '../../src/addChat';
import { connected } from '../support/chatHarness';
import { HostWebsite } from '../support/hostWebsite';

let mongoUrl: string;
let shop: HostWebsite;
const sockets: Socket[] = [];
const CONVERSATIONS = '/chat/v1/conversations';

beforeEach(async () => {
  vi.spyOn(console, 'log').mockReturnValue(undefined);
  mongoUrl = inject('mongoUrlTemplate').replace('DATABASE', `host-${randomUUID()}`);
  shop = await start({ mongoUrl });
});
afterEach(async () => {
  sockets.splice(0).forEach((socket) => socket.disconnect());
  await shop.stop();
  const db = await mongoose.createConnection(mongoUrl).asPromise();
  await db.dropDatabase();
  await db.close();
});

async function start(...args: ConstructorParameters<typeof HostWebsite>): Promise<HostWebsite> {
  const website = new HostWebsite(...args);
  Object.assign(website.people, { asha: { id: 5, name: 'Asha' }, mina: { id: 6 }, ravi: { id: 5, name: 'Ravi', isSupport: true } });
  return (await website.start()).ready();
}
function live(token: string, extraHeaders?: Record<string, string>): Socket {
  const socket = io(shop.url, { path: '/chat/socket.io', auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true, extraHeaders });
  sockets.push(socket);
  return socket;
}

describe('inside a website', () => {
  it('lets a customer and support staff of the website chat live', async () => {
    const { body } = await shop.as('asha', 'POST', CONVERSATIONS);
    await shop.as('ravi', 'POST', `${CONVERSATIONS}/${body.data.id}/participants`);
    const [asha, ravi] = [live(await shop.token('asha')), live(await shop.token('ravi'))];
    await Promise.all([connected(asha), connected(ravi)]);
    const arrived = new Promise<any>((resolve) => ravi.once('new-message', resolve));
    await asha.emitWithAck('send-message', { conversationId: body.data.id, body: 'Hello', clientMessageId: randomUUID() });
    expect(JSON.stringify(await arrived)).toContain('Hello');
  });

  it('leaves the pages of the website alone', async () => {
    expect(await (await fetch(`${shop.url}/own`)).text()).toBe('own page');
    const missing = await fetch(`${shop.url}/nope`);
    expect([missing.status, await missing.text()]).toEqual([404, 'own not-found page']);
    expect((await fetch(`${shop.url}/own`)).headers.get('referrer-policy')).toBeNull();
  });

  it('serves both scripts', async () => {
    for (const name of ['widget.js', 'inbox.js']) expect((await fetch(`${shop.url}/chat/${name}`)).status).toBe(200);
  });

  it('works next to live connections of the website itself', async () => {
    const own = new Server(shop.server);
    own.on('connection', (socket) => socket.emit('own', 'hi'));
    const socket = io(shop.url, { transports: ['websocket'], reconnection: false, forceNew: true });
    sockets.push(socket);
    expect(await new Promise((resolve) => socket.once('own', resolve))).toBe('hi');
    await connected(live(await shop.token('asha')));
  });

  it('works next to a Mongoose model of the website with the same name', async () => {
    const own = await mongoose.connect(mongoUrl);
    const Message = own.model('Message', new own.Schema({ mine: String }));
    await Message.create({ mine: 'yes' });
    await shop.as('asha', 'POST', CONVERSATIONS);
    expect(await Message.countDocuments()).toBe(1);
    await mongoose.disconnect();
    expect((await shop.as('asha', 'GET', CONVERSATIONS)).body.data).toHaveLength(1);
  });

  it('close() ends the chat but not the website', async () => {
    const socket = live(await shop.token('asha'));
    await connected(socket);
    const ended = new Promise((resolve) => socket.once('disconnect', resolve));
    await shop.chat.close();
    await ended;
    expect(await (await fetch(`${shop.url}/own`)).text()).toBe('own page');
  });

  it('can only be added once', () => {
    expect(() => addChat({ app: shop.app, server: shop.server, mongoUrl, getUser: () => null })).toThrow('already added');
  });
});

const framework5 = express5 as unknown as { (): Express; json(): RequestHandler; urlencoded(options: object): RequestHandler };
describe.each([['Express 4', express, express], ['Express 5', framework5, framework5]])('a website with %s', (_name, framework, parsers) => {
  it.each<[string, RequestHandler | null]>([
    ['reads JSON itself', parsers.json()],
    ['reads only forms', parsers.urlencoded({ extended: true })],
    ['reads nothing', null],
  ])('that %s: bodies and queries reach the chat', async (_how, bodyParser) => {
    await shop.stop();
    shop = await start({ mongoUrl }, { framework, bodyParser });
    const { status, body } = await shop.as('asha', 'POST', CONVERSATIONS, { subject: 'Where is my order?' });
    expect([status, body.data.subject]).toEqual([201, 'Where is my order?']);
    await shop.as('mina', 'POST', CONVERSATIONS);
    expect((await shop.as('ravi', 'GET', `${CONVERSATIONS}?limit=1&filter=waiting`)).body.data).toHaveLength(1);
    expect((await shop.as('ravi', 'GET', CONVERSATIONS)).body.data).toHaveLength(2);
  });
});

describe('who may use it', () => {
  it('gives no token when nobody is signed in', async () => {
    expect((await shop.askToken(null)).status).toBe(401);
  });

  it('gives a token to its own pages, also behind a proxy, and never lets it be cached', async () => {
    const own = await shop.askToken('asha', { Origin: shop.url });
    expect([own.status, own.headers.get('cache-control')]).toEqual([200, 'no-store']);
    const proxied = { Origin: 'https://shop.test', 'Sec-Fetch-Site': 'same-origin' };
    expect((await shop.askToken('asha', proxied)).status).toBe(200);
  });

  it.each([
    { Origin: 'https://evil.test' },
    { Origin: 'null' },
    { Origin: 'https://evil.test', 'Sec-Fetch-Site': 'cross-site' },
    { Origin: 'https://evil.shop.test', 'Sec-Fetch-Site': 'same-site' },
  ])('gives no token to a page of another website, even with the login cookie (%o)', async (headers) => {
    const reply = await shop.askToken('asha', headers as Record<string, string>);
    expect([reply.status, reply.headers.get('access-control-allow-origin')]).toEqual([403, null]);
  });

  it('a token works only on the address it was given to', async () => {
    const { token } = (await (await shop.askToken('asha', { Origin: shop.url })).json()) as { token: string };
    await connected(live(token, { Origin: shop.url }));
    await expect(connected(live(token, { Origin: 'https://evil.test' }))).rejects.toMatchObject({ data: { code: 'FORBIDDEN' } });
  });

  it('a customer and an agent with the same id stay two people', async () => {
    const { id } = (await shop.as('mina', 'POST', CONVERSATIONS)).body.data;
    await shop.as('ravi', 'POST', `${CONVERSATIONS}/${id}/participants`);
    expect((await shop.as('ravi', 'GET', `${CONVERSATIONS}/${id}`)).status).toBe(200);
    expect((await shop.as('asha', 'GET', `${CONVERSATIONS}/${id}`)).status).toBe(404);
  });

  it('a mistake in getUser gives an error, and its details stay in the log', async () => {
    shop.people.broken = { id: {} as never };
    const reply = await shop.askToken('broken');
    expect([reply.status, await reply.text()]).toEqual([500, expect.not.stringContaining('getUser')]);
    expect(vi.mocked(console.error).mock.calls.flat().join(' ')).toContain('usable "id"');
  });
});

describe('two websites that share one database', () => {
  it('see nothing of each other', async () => {
    const { id } = (await shop.as('asha', 'POST', CONVERSATIONS)).body.data;
    const oldToken = await shop.token('ravi');
    await shop.stop();
    shop = await start({ mongoUrl, website: 'clinic' });
    expect((await shop.as('ravi', 'GET', CONVERSATIONS)).body.data).toEqual([]);
    expect((await shop.as('ravi', 'GET', `${CONVERSATIONS}/${id}`)).status).toBe(404);
    expect((await shop.as('asha', 'GET', `${CONVERSATIONS}/${id}`)).status).toBe(404);
    const stolen = await fetch(shop.url + CONVERSATIONS, { headers: { Authorization: `Bearer ${oldToken}` } });
    expect(stolen.status).toBe(401);
  });
});

it('pages on another address of the website may use it, and their cookie comes along', async () => {
  await shop.stop();
  shop = await start({ mongoUrl, allowedOrigins: ['https://www.shop.test'], path: '/chat' });
  const reply = await shop.askToken('asha', { Origin: 'https://www.shop.test', 'Sec-Fetch-Site': 'cross-site' });
  expect(reply.status).toBe(200);
  expect(reply.headers.get('access-control-allow-origin')).toBe('https://www.shop.test');
  expect(reply.headers.get('access-control-allow-credentials')).toBe('true');
});
