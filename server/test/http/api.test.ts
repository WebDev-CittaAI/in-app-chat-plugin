import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ConversationRepository } from '../../src/data/conversationRepository';
import { callHttp, ChatHarness } from '../support/chatHarness';

const chat = new ChatHarness();
beforeAll(() => chat.start());
afterAll(() => chat.stop());

const bodies = (reply: { body: any }) => reply.body.data.map((m: any) => m.body);

describe('basics', () => {
  it('answers a health check with security headers and without naming the framework', async () => {
    const { status, headers } = await callHttp(`${chat.url}/health`, { method: 'GET' });
    expect(status).toBe(200);
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('x-powered-by')).toBeNull();
    expect(headers.get('strict-transport-security')).toBeNull();
  });

  it('refuses a missing or invalid token', async () => {
    for (const token of [undefined, 'garbage']) {
      const reply = await callHttp(`${chat.url}/v1/conversations`, { method: 'GET', token });
      expect(reply).toMatchObject({ status: 401, body: { error: { code: 'UNAUTHORIZED' } } });
    }
  });

  it('answers unknown addresses, broken JSON and huge bodies as JSON errors', async () => {
    expect((await callHttp(`${chat.url}/nope`, { method: 'GET' })).body.error.code).toBe('NOT_FOUND');
    const post = (body: string) =>
      fetch(`${chat.url}/v1/conversations`, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } });
    for (const body of ['{broken', JSON.stringify({ x: 'x'.repeat(70_000) })]) {
      const response = await post(body);
      expect(response.status).toBe(400);
      expect(((await response.json()) as any).error.code).toBe('INVALID');
    }
  });

  it('gives out working dev tokens, and refuses bad requests for one', async () => {
    const ask = (body: unknown) => callHttp(`${chat.url}/dev/tokens`, { method: 'POST', body });
    const { token } = (await ask({ site: 'site-a', userId: 'x', role: 'member' })).body.data;
    expect((await callHttp(`${chat.url}/v1/conversations`, { method: 'GET', token })).status).toBe(200);
    expect((await ask({ site: 'site-a', userId: 'x', role: 'owner' })).status).toBe(400);
  });

  it('limits how fast one person can call it', async () => {
    const user = await chat.connect('site-a', 'member', 'http-flood');
    const replies = await Promise.all(Array.from({ length: 140 }, () => user.http('GET', '/v1/conversations')));
    const refused = replies.find((r) => r.status === 429)!;
    expect(refused.body.error.code).toBe('RATE_LIMITED');
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});

describe('starting a conversation', () => {
  it('is created once when retried, even at the same moment', async () => {
    const member = await chat.connect('site-a', 'member', 'starter');
    const input = { subject: 'Late order', clientConversationId: randomUUID() };
    const start = () => member.http('POST', '/v1/conversations', input);
    const replies = [...(await Promise.all([start(), start(), start()])), await start()];

    expect(replies.map((r) => r.status).sort()).toEqual([200, 200, 200, 201]);
    expect(new Set(replies.map((r) => r.body.data.id)).size).toBe(1);
    expect(replies[0].body.data).toMatchObject({ subject: 'Late order', createdBy: 'starter' });
  });

  it('is for members only, and checks its input', async () => {
    const agent = await chat.connect('site-a', 'agent', 'starting-agent');
    expect((await agent.http('POST', '/v1/conversations', {})).status).toBe(403);
    const member = await chat.connect('site-a', 'member', 'bad-starter');
    expect((await member.http('POST', '/v1/conversations', { subject: 'x'.repeat(201) })).status).toBe(400);
  });
});

describe('inside one site', () => {
  it("a member cannot see, open or write in another member's conversation", async () => {
    const { conversationId } = await chat.pair('site-a', 'owner', 'owner-agent');
    const other = await chat.connect('site-a', 'member', 'nosy');
    expect((await other.http('GET', `/v1/conversations/${conversationId}/messages`)).status).toBe(404);
    expect((await other.http('GET', '/v1/conversations')).body.data).toEqual([]);
    expect((await other.http('POST', `/v1/conversations/${conversationId}/participants`)).status).toBe(404);
    expect((await other.emit('send-message', { conversationId, body: 'hi' })).error?.code).toBe('NOT_FOUND');
  });

  it('a member cannot use the staff route on their own conversation', async () => {
    const member = await chat.connect('site-a', 'member', 'self-join');
    const id = await chat.startConversation(member);
    expect((await member.http('POST', `/v1/conversations/${id}/participants`)).status).toBe(403);
  });

  it('an agent can look at any conversation but must join before replying, typing or marking read', async () => {
    const member = await chat.connect('site-a', 'member', 'waiting');
    const agent = await chat.connect('site-a', 'agent', 'looker');
    const conversationId = await chat.startConversation(member);
    await agent.waitFor('conversation-created', (c) => c.id === conversationId);
    const { message } = (await member.emit('send-message', { conversationId, body: 'anyone?' })).data;
    await agent.waitFor('new-message', (m) => m.id === message.id); // all staff get it

    await agent.emit('join-conversation', { conversationId });
    await agent.emit('message-read', { messageId: message.id });
    expect((await agent.emit('send-message', { conversationId, body: 'hi' })).error?.code).toBe('FORBIDDEN');
    expect((await agent.emit('typing', { conversationId, isTyping: true })).error?.code).toBe('FORBIDDEN');
    expect((await agent.http('PUT', `/v1/conversations/${conversationId}/read`)).status).toBe(403);
    const seen = await agent.http('GET', `/v1/conversations/${conversationId}/messages`);
    expect(seen.body.data[0]).toMatchObject({ body: 'anyone?', readAt: null });

    const join = () => agent.http('POST', `/v1/conversations/${conversationId}/participants`);
    expect((await join()).body.data.participants).toHaveLength(2);
    expect((await join()).body.data.participants).toHaveLength(2); // joining twice changes nothing
    expect((await agent.emit('send-message', { conversationId, body: 'hi' })).data.message.body).toBe('hi');
    await member.waitFor('participant-joined', (e) => e.userId === 'looker');
  });

  it('all staff get new messages, also after a colleague joined, but other members never do', async () => {
    const { member, conversationId } = await chat.pair('site-a', 'claimed', 'claimer');
    const colleague = await chat.connect('site-a', 'agent', 'colleague');
    const stranger = await chat.connect('site-a', 'member', 'stranger');
    await member.emit('send-message', { conversationId, body: 'for the inbox of the whole team' });
    await colleague.waitFor('new-message', (m) => m.conversationId === conversationId);
    await stranger.emit('leave-conversation', { conversationId }); // round trip
    expect(stranger.events).toEqual([]);
  });

  it("one agent reading a colleague's message does not tick it, but the member does", async () => {
    const { member, agent, conversationId } = await chat.pair('site-a', 'm-3way', 'a-3way');
    const second = await chat.connect('site-a', 'admin', 'b-3way');
    await second.http('POST', `/v1/conversations/${conversationId}/participants`);
    const { message } = (await agent.emit('send-message', { conversationId, body: 'staff message' })).data;

    await second.emit('message-read', { messageId: message.id });
    await second.http('PUT', `/v1/conversations/${conversationId}/read`);
    const readAt = async () =>
      (await agent.http('GET', `/v1/conversations/${conversationId}/messages`)).body.data[0].readAt;
    expect(await readAt()).toBeNull();
    expect(agent.received('conversation-read')).toEqual([]);

    await member.http('PUT', `/v1/conversations/${conversationId}/read`);
    expect(await agent.waitFor('conversation-read')).toMatchObject({ conversationId, readBy: 'm-3way' });
    expect(await readAt()).not.toBeNull();
  });
});

describe('message history', () => {
  it('pages backwards and forwards without gaps or repeats', async () => {
    const { member, conversationId } = await chat.pair('site-a', 'pager', 'pager-agent');
    const texts = ['1', '2', '3', '4', '5'];
    // Sent together, so several can share a millisecond. The order the server stored is what counts.
    await Promise.all(texts.map((body) => member.emit('send-message', { conversationId, body })));
    const get = (query: string) => member.http('GET', `/v1/conversations/${conversationId}/messages?limit=2${query}`);
    const all = await member.http('GET', `/v1/conversations/${conversationId}/messages`);
    expect(bodies(all).sort()).toEqual(texts);
    const ids = all.body.data.map((m: any) => m.id);

    const back: string[] = [];
    for (let cursor: string | null = ''; cursor !== null; ) {
      const page = await get(cursor && `&before=${cursor}`);
      back.unshift(...page.body.data.map((m: any) => m.id));
      cursor = page.body.meta.nextCursor;
    }
    expect(back).toEqual(ids);

    const forward: string[] = [];
    for (let cursor: string | null = ids[0]; cursor !== null; ) {
      const page = await get(`&after=${cursor}`);
      forward.push(...page.body.data.map((m: any) => m.id));
      cursor = page.body.meta.nextCursor;
    }
    expect(forward).toEqual(ids.slice(1));
  });

  it.each(['?before=bad', '?limit=0', '?limit=101', `?before=${'a'.repeat(24)}&after=${'a'.repeat(24)}`, `?after=${'a'.repeat(24)}`, '?before[$ne]=x'])(
    'refuses %s', async (query) => {
      const member = await chat.connect('site-a', 'member', `bad-query-${randomUUID()}`);
      const id = await chat.startConversation(member);
      expect((await member.http('GET', `/v1/conversations/${id}/messages${query}`)).status).toBe(400);
    });

  it('refuses an address that is not a conversation id', async () => {
    const member = await chat.connect('site-a', 'member', 'bad-id');
    expect((await member.http('GET', '/v1/conversations/not-an-id/messages')).status).toBe(400);
  });
});

describe('inbox', () => {
  it('is sorted by newest activity, with the last message and unread count', async () => {
    const { member, agent, conversationId: older } = await chat.pair('site-a', 'inbox', 'inbox-agent');
    const newer = await chat.startConversation(member);
    await agent.emit('send-message', { conversationId: older, body: 'one' });
    await agent.emit('send-message', { conversationId: older, body: 'two' });
    const inbox = async () => (await member.http('GET', '/v1/conversations')).body.data;

    expect(await inbox()).toMatchObject([
      { id: older, unreadCount: 2, lastMessage: { body: 'two' } },
      { id: newer, unreadCount: 0, lastMessage: null },
    ]);
    await member.http('PUT', `/v1/conversations/${older}/read`);
    expect((await inbox())[0].unreadCount).toBe(0);
  });

  it('shows staff who is waiting and which ones are theirs', async () => {
    const { agent, conversationId: mine } = await chat.pair('site-b', 'filter-1', 'filter-agent');
    const { conversationId: colleagues } = await chat.pair('site-b', 'filter-2', 'filter-colleague');
    const waiting = await chat.startConversation(await chat.connect('site-b', 'member', 'filter-3'));
    const ids = async (query: string) => (await agent.http('GET', `/v1/conversations${query}`)).body.data.map((c: any) => c.id);
    expect(await ids('?filter=waiting')).toEqual([waiting]);
    expect(await ids('?filter=mine')).toEqual([mine]);
    expect(await ids('')).toEqual([waiting, colleagues, mine]);
    await agent.http('POST', `/v1/conversations/${waiting}/participants`);
    expect(await ids('?filter=waiting')).toEqual([]);
    expect((await agent.http('GET', '/v1/conversations?filter=other')).status).toBe(400);
  });

  it('a filter never shows a member the chats of others', async () => {
    const [one, two] = [await chat.connect('site-a', 'member', 'nosy'), await chat.connect('site-a', 'member', 'private')];
    const own = await chat.startConversation(one);
    const other = await chat.startConversation(two);
    const reply = await one.http('GET', '/v1/conversations?filter=waiting');
    expect(reply.body.data.map((c: any) => c.id)).toEqual([own]);
    expect((await one.http('GET', `/v1/conversations/${other}`)).status).toBe(404);
  });

  it('one conversation can be loaded as it looks there', async () => {
    const { member, agent, conversationId } = await chat.pair('site-a', 'single', 'single-agent');
    await member.emit('send-message', { conversationId, body: 'hello' });
    const { body } = await agent.http('GET', `/v1/conversations/${conversationId}`);
    expect(body.data).toMatchObject({ id: conversationId, unreadCount: 1, lastMessage: { body: 'hello' } });
  });

  it('pages through everything once', async () => {
    const member = await chat.connect('site-a', 'member', 'inbox-pages');
    const created = [];
    for (let i = 0; i < 3; i++) created.unshift(await chat.startConversation(member));
    const first = await member.http('GET', '/v1/conversations?limit=2');
    const second = await member.http('GET', `/v1/conversations?limit=2&cursor=${first.body.meta.nextCursor}`);
    expect([...first.body.data, ...second.body.data].map((c: any) => c.id)).toEqual(created);
    expect(second.body.meta.nextCursor).toBeNull();
    expect((await member.http('GET', '/v1/conversations?cursor=bad')).status).toBe(400);
  });
});

it('a stored message is never reported as failed when only the inbox sorting could not be updated', async () => {
  const { member, agent, conversationId } = await chat.pair('site-a', 'half-fail', 'half-fail-agent');
  const broken = vi.spyOn(ConversationRepository.prototype, 'recordActivity').mockRejectedValueOnce(new Error('db'));
  const reply = await member.emit('send-message', { conversationId, body: 'still sent' });
  broken.mockRestore();
  expect(reply.data.message.body).toBe('still sent');
  await agent.waitFor('new-message', (m) => m.body === 'still sent');
});
