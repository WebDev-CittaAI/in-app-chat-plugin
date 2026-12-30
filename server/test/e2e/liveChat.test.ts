import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ChatHarness } from '../support/chatHarness';

const chat = new ChatHarness();
beforeAll(() => chat.start());
afterEach(() => chat.disconnectAll());
afterAll(() => chat.stop());

describe('two people of one site', () => {
  it('exchange live messages in both directions', async () => {
    const { member, agent, conversationId } = await chat.pair('site-a', 'm-live', 'a-live');

    const sent = await member.emit('send-message', { conversationId, body: '  Hello, I need help  ' });
    expect(sent.data.message).toMatchObject({ body: 'Hello, I need help', senderId: 'm-live', senderRole: 'member' });
    expect(await agent.waitFor('new-message')).toEqual(sent.data.message);

    await agent.emit('send-message', { conversationId, body: 'Hi! How can I help?' });
    expect(await member.waitFor('new-message')).toMatchObject({ body: 'Hi! How can I help?', senderName: 'agent a-live' });
  });

  it('get each message exactly once, and the sending tab gets no copy', async () => {
    const { member, agent, conversationId } = await chat.pair('site-a', 'm-once', 'a-once');
    const otherTab = await chat.connect('site-a', 'member', 'm-once');

    await member.emit('send-message', { conversationId, body: 'one' });
    await agent.waitFor('new-message');
    await otherTab.waitFor('new-message');
    await agent.emit('send-message', { conversationId, body: 'two' }); // a later event as the end marker
    await member.waitFor('new-message', (m) => m.body === 'two');

    expect(agent.received('new-message')).toHaveLength(1);
    expect(member.received('new-message').map((m) => m.body)).toEqual(['two']);
  });

  it('see delivered and read ticks', async () => {
    const { member, agent, conversationId } = await chat.pair('site-a', 'm-tick', 'a-tick');
    const { data } = await member.emit('send-message', { conversationId, body: 'tick me' });
    const messageId = data.message.id;

    await agent.emit('message-ack', { messageId });
    expect(await member.waitFor('message-delivered')).toMatchObject({ conversationId, messageId });
    await agent.emit('message-read', { messageId });
    expect(await member.waitFor('message-read')).toMatchObject({ conversationId, messageId });

    const history = await member.http('GET', `/v1/conversations/${conversationId}/messages`);
    expect(history.body.data[0]).toMatchObject({ deliveredAt: expect.any(String), readAt: expect.any(String) });
  });

  it('see each other typing', async () => {
    const { member, agent, conversationId } = await chat.pair('site-a', 'm-type', 'a-type');
    await member.emit('typing', { conversationId, isTyping: true });
    expect(await agent.waitFor('user-typing')).toEqual({ conversationId, userId: 'm-type', role: 'member', isTyping: true });
    expect(member.received('user-typing')).toEqual([]);
  });

  it('see each other go offline and come back', async () => {
    const { member, agent, conversationId } = await chat.pair('site-a', 'm-pres', 'a-pres');
    member.socket.disconnect();
    expect(await agent.waitFor('user-presence', (p) => !p.online)).toMatchObject({ userId: 'm-pres', lastSeenAt: expect.any(String) });

    await member.reconnect();
    expect(await agent.waitFor('user-presence', (p) => p.online)).toMatchObject({ userId: 'm-pres', lastSeenAt: null });
    const joined = await member.emit('join-conversation', { conversationId });
    expect(joined.data.presence).toEqual([{ userId: 'a-pres', online: true, lastSeenAt: null }]);
  });

  it('stay online while another tab is still open', async () => {
    const { member, agent } = await chat.pair('site-a', 'm-tabs', 'a-tabs');
    const secondTab = await chat.connect('site-a', 'member', 'm-tabs');
    member.socket.disconnect();
    await agent.emit('typing', {}); // round trip, so the server has seen the disconnect
    expect(agent.received('user-presence').filter((p) => !p.online)).toEqual([]);
    secondTab.socket.disconnect();
    await agent.waitFor('user-presence', (p) => !p.online);
  });
});

describe('sending again after a lost reply', () => {
  it('returns the stored message and does not deliver it twice', async () => {
    const { member, agent, conversationId } = await chat.pair('site-a', 'm-retry', 'a-retry');
    const payload = { conversationId, body: 'only once', clientMessageId: randomUUID() };

    const first = await member.emit('send-message', payload);
    const again = await member.emit('send-message', payload);

    expect(first.data.isDuplicate).toBe(false);
    expect(again.data).toEqual({ message: first.data.message, isDuplicate: true });
    await member.emit('send-message', { conversationId, body: 'end marker' });
    await agent.waitFor('new-message', (m) => m.body === 'end marker');
    expect(agent.received('new-message')).toHaveLength(2);
  });

  it('stores one message even when both attempts arrive together', async () => {
    const { member, conversationId } = await chat.pair('site-a', 'm-race', 'a-race');
    const payload = { conversationId, body: 'race', clientMessageId: randomUUID() };
    const replies = await Promise.all(Array.from({ length: 8 }, () => member.emit('send-message', payload)));

    expect(new Set(replies.map((r) => r.data.message.id)).size).toBe(1);
    expect(replies.filter((r) => !r.data.isDuplicate)).toHaveLength(1);
  });

  it('refuses an id that was already used in another conversation', async () => {
    const { member, conversationId } = await chat.pair('site-a', 'm-reuse', 'a-reuse');
    const other = await chat.startConversation(member);
    const clientMessageId = randomUUID();
    await member.emit('send-message', { conversationId, body: 'x', clientMessageId });
    const reply = await member.emit('send-message', { conversationId: other, body: 'x', clientMessageId });
    expect(reply.error?.code).toBe('CONFLICT');
  });
});

describe('coming back after being offline', () => {
  it('marks waiting messages delivered and returns exactly the missed ones', async () => {
    const { member, agent, conversationId } = await chat.pair('site-a', 'm-back', 'a-back');
    const seen = await agent.emit('send-message', { conversationId, body: 'seen' });
    await member.waitFor('new-message');
    member.socket.disconnect();
    await agent.waitFor('user-presence', (p) => !p.online);
    for (const body of ['missed 1', 'missed 2']) await agent.emit('send-message', { conversationId, body });

    await member.reconnect();

    await agent.waitFor('message-delivered');
    const missed = await member.http('GET', `/v1/conversations/${conversationId}/messages?after=${seen.data.message.id}`);
    expect(missed.body.data.map((m: any) => m.body)).toEqual(['missed 1', 'missed 2']);
    expect(missed.body.data.every((m: any) => m.deliveredAt)).toBe(true);
    expect(missed.body.meta).toEqual({ hasMore: false, nextCursor: null });
  });
});
