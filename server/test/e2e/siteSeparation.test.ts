import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChatHarness, type TestUser } from '../support/chatHarness';

/**
 * The most important tests here: nobody on site B can touch site A, even knowing its ids and even
 * with exactly the same user ids. The intruders on B copy the ids of the member and agent on A.
 */
const MEMBER_ID = '42';
const AGENT_ID = '7';

// A new server and database per test: the same few people start over with full rate limits.
const chat = new ChatHarness();
afterEach(() => chat.stop());

let member: TestUser;
let agent: TestUser;
let conversationId: string;
let messageId: string;
let intruders: TestUser[];

beforeEach(async () => {
  await chat.start();
  ({ member, agent, conversationId } = await chat.pair('site-a', MEMBER_ID, AGENT_ID));
  messageId = (await member.emit('send-message', { conversationId, body: 'private to A' })).data.message.id;
  intruders = [
    await chat.connect('site-b', 'member', MEMBER_ID),
    await chat.connect('site-b', 'agent', AGENT_ID),
    await chat.connect('site-b', 'admin', AGENT_ID),
  ];
});

describe('a person on site B holding a site A conversation id', () => {
  it('cannot load it or its messages', async () => {
    for (const intruder of intruders) {
      expect((await intruder.http('GET', `/v1/conversations/${conversationId}`)).status).toBe(404);
      const reply = await intruder.http('GET', `/v1/conversations/${conversationId}/messages`);
      expect(reply).toMatchObject({ status: 404, body: { error: { code: 'NOT_FOUND' } } });
    }
  });

  it('gets the same answer as for a conversation that does not exist', async () => {
    const real = await intruders[1].emit('join-conversation', { conversationId });
    const madeUp = await intruders[1].emit('join-conversation', { conversationId: 'f'.repeat(24) });
    expect(real).toEqual(madeUp);
  });

  it('does not see it in their inbox', async () => {
    const waiting = await chat.startConversation(await chat.connect('site-a', 'member', 'waiting'));
    for (const intruder of intruders) {
      for (const filter of ['', '?filter=mine', '?filter=waiting']) {
        const inbox = await intruder.http('GET', `/v1/conversations${filter}`);
        const ids = inbox.body.data.map((c: any) => c.id);
        expect(ids).not.toContain(conversationId);
        expect(ids).not.toContain(waiting);
      }
    }
  });

  it('cannot open it live, take part in it or mark it read', async () => {
    for (const intruder of intruders) {
      expect((await intruder.emit('join-conversation', { conversationId })).error?.code).toBe('NOT_FOUND');
      expect((await intruder.http('POST', `/v1/conversations/${conversationId}/participants`)).status).toBe(404);
      expect((await intruder.http('PUT', `/v1/conversations/${conversationId}/read`)).status).toBe(404);
    }
  });

  it('cannot send to it or show as typing in it', async () => {
    for (const intruder of intruders) {
      expect((await intruder.emit('send-message', { conversationId, body: 'from B' })).error?.code).toBe('NOT_FOUND');
      expect((await intruder.emit('typing', { conversationId, isTyping: true })).error?.code).toBe('FORBIDDEN');
    }
    const history = await member.http('GET', `/v1/conversations/${conversationId}/messages`);
    expect(history.body.data.map((m: any) => m.body)).toEqual(['private to A']);
    expect(agent.received('user-typing')).toEqual([]);
  });

  it('cannot tick its messages', async () => {
    for (const intruder of intruders) {
      await intruder.emit('message-ack', { messageId });
      await intruder.emit('message-read', { messageId });
    }
    const history = await member.http('GET', `/v1/conversations/${conversationId}/messages`);
    expect(history.body.data[0]).toMatchObject({ deliveredAt: null, readAt: null });
    expect(member.received('message-read')).toEqual([]);
  });

  it('cannot use one of its messages as a page cursor', async () => {
    const own = await chat.startConversation(intruders[0]);
    const reply = await intruders[0].http('GET', `/v1/conversations/${own}/messages?after=${messageId}`);
    expect(reply).toMatchObject({ status: 400, body: { error: { message: 'Unknown cursor' } } });
  });

  it('cannot switch site by naming one in the payload', async () => {
    const forged = { conversationId, body: 'forged', siteId: 'site-a', site: 'site-a', senderId: MEMBER_ID };
    expect((await intruders[0].emit('send-message', forged)).error?.code).toBe('NOT_FOUND');
    const listed = await intruders[1].http('GET', '/v1/conversations?siteId=site-a&site=site-a');
    expect(listed.body.data.map((c: any) => c.id)).not.toContain(conversationId);
  });

  it('cannot switch site with a site A token on an open connection', async () => {
    const reply = await intruders[0].emit('refresh-token', { token: member.token });
    expect(reply.error?.code).toBe('UNAUTHORIZED');
  });
});

describe('live events on site A', () => {
  it('never reach site B: messages, ticks, typing, joining, reading and presence', async () => {
    const before = intruders.map((i) => i.events.length);
    const second = await chat.startConversation(member); // conversation-created goes to A's staff
    await agent.http('POST', `/v1/conversations/${second}/participants`);
    await agent.emit('send-message', { conversationId, body: 'secret' });
    await agent.emit('typing', { conversationId, isTyping: true });
    await agent.emit('message-read', { messageId });
    await agent.http('PUT', `/v1/conversations/${conversationId}/read`);
    agent.socket.disconnect();
    await member.waitFor('user-presence', (p) => !p.online); // the last event on A
    // A connection keeps its order, so after this reply any leaked event would already be here.
    for (const intruder of intruders) await intruder.emit('leave-conversation', { conversationId });

    const names = new Set(member.events.map((e) => e.name));
    expect([...names]).toEqual(expect.arrayContaining(
      ['conversation-created', 'participant-joined', 'new-message', 'user-typing', 'message-read', 'conversation-read', 'user-presence'],
    ));
    expect(intruders.map((i) => i.events.length)).toEqual(before);
  });
});

describe('the same user id on both sites', () => {
  it('has separate presence: B being online does not make A look online', async () => {
    member.socket.disconnect();
    expect(await agent.waitFor('user-presence', (p) => !p.online)).toMatchObject({ userId: MEMBER_ID });
    const joined = await agent.emit('join-conversation', { conversationId }); // B's "42" is still connected
    expect(joined.data.presence).toEqual([{ userId: MEMBER_ID, online: false, lastSeenAt: expect.any(String) }]);
  });

  it('has separate retry ids: the same clientMessageId on both sites stores two messages', async () => {
    const own = await chat.startConversation(intruders[0]);
    const clientMessageId = randomUUID();
    const onA = await member.emit('send-message', { conversationId, body: 'A text', clientMessageId });
    const onB = await intruders[0].emit('send-message', { conversationId: own, body: 'B text', clientMessageId });
    expect(onB.data).toMatchObject({ isDuplicate: false, message: { body: 'B text' } });
    expect(onB.data.message.id).not.toBe(onA.data.message.id);
  });

  it('has separate rate limits: a flood on B does not slow down A', async () => {
    const own = await chat.startConversation(intruders[0]);
    const flood = Array.from({ length: 60 }, () => intruders[0].emit('send-message', { conversationId: own, body: 'x' }));
    expect((await Promise.all(flood)).some((r) => r.error?.code === 'RATE_LIMITED')).toBe(true);
    expect((await member.emit('send-message', { conversationId, body: 'still fine' })).error).toBeUndefined();
  });
});
