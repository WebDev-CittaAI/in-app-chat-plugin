import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_MESSAGE_LENGTH } from '../../src/config/limits';
import { ChatHarness, type TestUser } from '../support/chatHarness';

const chat = new ChatHarness();
let member: TestUser;
let conversationId: string;
beforeAll(async () => {
  await chat.start();
  ({ member, conversationId } = await chat.pair('site-a', 'payloads', 'payloads-agent'));
});
afterAll(() => chat.stop());

const EVENTS = ['join-conversation', 'leave-conversation', 'send-message', 'message-ack', 'message-read', 'typing', 'refresh-token'];

/** `{ toString: null }` is the kind of payload that once stopped the whole NOS chat process. */
const JUNK: [string, unknown][] = [
  ['nothing', undefined],
  ['null', null],
  ['a number', 42],
  ['a string', 'x'],
  ['an array', [{}]],
  ['an empty object', {}],
  ['objects that cannot become text', { conversationId: { toString: null }, messageId: { toString: null }, token: { toString: null } }],
  ['query operators', { conversationId: { $ne: null }, messageId: { $ne: null }, token: { $ne: null }, body: 'x' }],
];

describe('a malformed payload', () => {
  it.each(EVENTS)('to %s gets an error reply and the server keeps running', async (event) => {
    const user = await chat.connect('site-a', 'member', `junk-${event}`);
    for (const [, payload] of JUNK) {
      expect((await user.emit(event, payload)).error?.code).toMatch(/^(INVALID|RATE_LIMITED)$/);
    }
    expect((await member.emit('leave-conversation', { conversationId: 'a'.repeat(24) })).error).toBeUndefined();
  });

  it('without asking for a reply, or with junk in place of the callback, is harmless', async () => {
    for (const event of EVENTS) {
      member.socket.emit(event);
      member.socket.emit(event, null, 'not a function');
    }
    expect((await member.emit('join-conversation', { conversationId })).error).toBeUndefined();
  });
});

describe('send-message', () => {
  const send = (extra: object) => member.emit('send-message', { conversationId, body: 'ok', ...extra });

  it.each([
    ['an empty text', { body: '   ' }],
    ['a text that is too long', { body: 'x'.repeat(MAX_MESSAGE_LENGTH + 1) }],
    ['a text that is not text', { body: { a: 1 } }],
    ['a malformed clientMessageId', { clientMessageId: 'no spaces!' }],
  ])('refuses %s', async (_label, extra) => {
    expect((await send(extra)).error?.code).toBe('INVALID');
  });

  it('accepts the longest allowed text, and an id in capitals', async () => {
    expect((await send({ body: 'é'.repeat(MAX_MESSAGE_LENGTH) })).error).toBeUndefined();
    expect((await send({ conversationId: conversationId.toUpperCase() })).data.message.conversationId).toBe(conversationId);
  });

  it('takes the sender from the token, whatever the payload says', async () => {
    const { data } = await send({ senderId: 'boss', senderRole: 'admin', senderName: 'Boss', siteId: 'x' });
    expect(data.message).toMatchObject({ senderId: 'payloads', senderRole: 'member', senderName: 'member payloads' });
  });

  it('slows down a flood and says when to try again', async () => {
    const replies = await Promise.all(Array.from({ length: 40 }, () => send({})));
    expect(replies.find((r) => r.error)?.error).toMatchObject({ code: 'RATE_LIMITED', retryAfterMs: expect.any(Number) });
  });
});

describe('receipts', () => {
  it('ignore unknown messages and your own', async () => {
    const { member: me, conversationId: id } = await chat.pair('site-a', 'own-receipt', 'own-receipt-agent');
    const { message } = (await me.emit('send-message', { conversationId: id, body: 'mine' })).data;
    await me.emit('message-read', { messageId: message.id });
    expect((await me.emit('message-read', { messageId: 'a'.repeat(24) })).error).toBeUndefined();
    const history = await me.http('GET', `/v1/conversations/${id}/messages`);
    expect(history.body.data[0].readAt).toBeNull();
  });

  it('keep the first time when repeated, and reading also counts as delivered', async () => {
    const { member: me, agent, conversationId: id } = await chat.pair('site-a', 'repeat', 'repeat-agent');
    const { message } = (await me.emit('send-message', { conversationId: id, body: 'x' })).data;
    const stored = async () => (await me.http('GET', `/v1/conversations/${id}/messages`)).body.data[0];
    await agent.emit('message-read', { messageId: message.id });
    const first = await stored();
    expect(first.deliveredAt).toBe(first.readAt);
    await agent.emit('message-read', { messageId: message.id });
    await agent.emit('message-ack', { messageId: message.id });
    expect(await stored()).toEqual(first);
    expect(me.received('message-read')).toHaveLength(1);
  });
});
