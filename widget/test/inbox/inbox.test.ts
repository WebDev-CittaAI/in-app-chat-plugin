import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Message } from '../../src/chat/wire';
import { Inbox } from '../../src/inbox/inbox';
import { FakeInboxHttp, MEERA, RAVI } from '../support/fakeInboxHttp';
import { FakeSocket, message } from '../support/fakeServer';
import { fakeToken } from '../support/fakeToken';

let sockets: FakeSocket[] = [];
let http: FakeInboxHttp;
let agent: string | null;
let inbox: Inbox;
vi.mock('socket.io-client', () => ({
  io: () => {
    const socket = new FakeSocket();
    socket.answers['send-message'] = ({ conversationId, body, clientMessageId }) => {
      const stored = message({ conversationId, body, clientMessageId });
      http.chats.find((c) => c.id === conversationId)!.messages.push(stored);
      return { data: { message: stored } };
    };
    sockets.push(socket);
    return socket;
  },
}));

beforeEach(() => {
  sockets = [];
  http = new FakeInboxHttp();
  agent = 'ravi';
  document.body.innerHTML = '<main id="chats"></main>';
  vi.stubGlobal('fetch', http.fetch);
  inbox = new Inbox(null);
});
afterEach(() => {
  inbox.stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const from = (customer: string, conversationId: string, changes: Partial<Message> = {}) =>
  message({ conversationId, senderId: customer.toLowerCase(), senderName: customer, senderRole: 'member', ...changes });
const host = () => document.querySelector<HTMLElement>('in-app-chat-inbox')!;
const all = <T extends HTMLElement>(selector: string) => [...host().shadowRoot!.querySelectorAll<T>(selector)];
const find = <T extends HTMLElement>(selector: string) => all<T>(selector)[0];
const socket = () => sockets.at(-1)!;
const settle = () => new Promise((resolve) => setTimeout(resolve, 15));
const names = () => all('.who').map((e) => e.textContent);
const row = (name: string) => all('.chat').find((e) => e.querySelector('.who')!.textContent === name)!;
const unread = (name: string) => row(name).querySelector<HTMLElement>('.count')!;
const bubbles = () => all('.bubble').map((b) => [...b.childNodes].find((n) => n.nodeType === 3)!.textContent);
const tab = async (name: string) => (all('.tab').find((e) => e.textContent!.startsWith(name))!.click(), settle());
const open = async (name: string) => (row(name).click(), settle());

async function start(options = {}) {
  inbox.start({ getToken: async () => agent && fakeToken({ sub: agent, role: 'agent' }), serverUrl: 'https://chat.test', target: '#chats', ...options });
  await settle();
}
async function write(text: string) {
  const input = find<HTMLTextAreaElement>('textarea');
  input.value = text;
  input.dispatchEvent(new Event('input'));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await settle();
}

describe('who sees the inbox', () => {
  it('nothing when nobody is signed in, or a customer is', async () => {
    http.add('Asha', [from('Asha', 'c1')]);
    agent = null;
    await start();
    expect(find('.problem').textContent).toContain('sign in');
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    await start({ getToken: async () => fakeToken({ role: 'member' }) });
    expect(find('.problem').textContent).toContain('not available');
    expect(http.calls).toEqual([]);
  });

  it('chats disappear from the screen when the agent signs out on the website', async () => {
    http.add('Asha', [from('Asha', 'c1')]);
    await start();
    agent = null;
    socket().receive('auth-expired');
    socket().disconnect();
    window.dispatchEvent(new Event('online'));
    await settle();
    expect(find('.root').classList.contains('closed')).toBe(true);
  });

  it('another agent starts from empty, and stop removes everything', async () => {
    http.add('Asha', [from('Asha', 'c1')]);
    await start();
    await open('Asha');
    agent = 'meera';
    socket().receive('auth-expired');
    socket().disconnect();
    window.dispatchEvent(new Event('online'));
    await settle();
    expect(document.querySelectorAll('in-app-chat-inbox')).toHaveLength(1);
    expect(all('.bubble')).toEqual([]);
    inbox.stop();
    expect(document.querySelector('in-app-chat-inbox')).toBeNull();
    expect(sockets.every((s) => !s.connected)).toBe(true);
  });
});

describe('the list', () => {
  beforeEach(async () => {
    http.add('Asha', [from('Asha', 'c1')]);
    http.add('Bela', [from('Bela', 'c2')], [RAVI]);
    http.add('Chen', [from('Chen', 'c3')], [MEERA]);
    await start();
  });

  it('has the waiting customers, my own chats, and all of them', async () => {
    expect(names()).toEqual(['Asha']);
    await tab('Mine');
    expect(names()).toEqual(['Bela']);
    await tab('All');
    expect(names()).toEqual(['Chen', 'Bela', 'Asha']);
    expect(all('.with').map((e) => e.textContent)).toEqual(['With Meera', 'With you', 'Waiting']);
  });

  it('counts new messages, but not in the chat of a colleague', async () => {
    await tab('All');
    socket().receive('new-message', from('Bela', 'c2', { body: 'Hello?' }));
    socket().receive('new-message', from('Chen', 'c3'));
    await settle();
    expect(names()).toEqual(['Chen', 'Bela', 'Asha']);
    expect(row('Bela').querySelector('.last')!.textContent).toBe('Hello?');
    expect(unread('Bela').textContent).toBe('2 new');
    expect(unread('Chen').hidden).toBe(true);
    expect(all('.tab').map((e) => e.textContent)).toEqual(['Waiting (1)', 'Mine (1)', 'All']);
  });

  it('shows a new customer at once, and an old chat that wakes up', async () => {
    const created = { id: 'c4', participants: [{ userId: 'dina', role: 'member', name: 'Dina' }], lastActivityAt: new Date().toISOString() };
    socket().receive('conversation-created', created);
    await settle();
    expect(names()).toEqual(['Dina', 'Asha']);
    const old = http.add('Emil', [from('Emil', 'c5')]);
    old.messages.push(from('Emil', 'c5', { body: 'Still there?', createdAt: '2030-01-01T00:00:00.000Z' }));
    socket().receive('new-message', old.messages[1]);
    await settle();
    expect(names()).toEqual(['Emil', 'Dina', 'Asha']);
  });

  it('a customer stops waiting for everybody when a colleague joins', async () => {
    http.chats[0].participants.push(MEERA);
    socket().receive('participant-joined', { conversation: http.item(http.chats[0]), userId: 'meera' });
    await settle();
    expect(names()).toEqual([]);
    expect(find('.side .note').textContent).toBe('No customer is waiting.');
  });

  it('is right again after a lost connection', async () => {
    socket().disconnect();
    await settle();
    expect(find('.problem').textContent).toContain('No connection');
    http.chats[0].participants.push(MEERA);
    http.add('Dina', [from('Dina', 'c4')]);
    window.dispatchEvent(new Event('online'));
    await settle();
    expect(find('.problem').hidden).toBe(true);
    expect(names()).toEqual(['Dina']);
  });
});

it('loads long lists in parts, without gaps', async () => {
  http.pageSize = 2;
  for (const name of ['A', 'B', 'C', 'D', 'E']) http.add(name, [from(name, `c-${name}`)]);
  await start();
  expect(names()).toEqual(['E', 'D']);
  expect(find('.tab').textContent).toBe('Waiting (2+)');
  const more = all('.side .older')[0];
  more.click();
  await settle();
  expect(names()).toEqual(['E', 'D', 'C', 'B']);
  more.click();
  await settle();
  expect(names()).toEqual(['E', 'D', 'C', 'B', 'A']);
  expect(more.hidden).toBe(true);
});

describe('a chat', () => {
  it('can be read without joining, and then nothing is marked as read', async () => {
    http.add('Asha', [from('Asha', 'c1', { body: 'Hi <b>there</b>' })]);
    await start();
    await open('Asha');
    expect(bubbles()).toEqual(['Hi <b>there</b>']);
    socket().receive('new-message', from('Asha', 'c1', { body: 'Anyone?' }));
    await settle();
    expect(bubbles()).toEqual(['Hi <b>there</b>', 'Anyone?']);
    expect(find('.composer').hidden).toBe(true);
    expect(socket().payloads('message-read')).toEqual([]);
    expect(http.calls).not.toContain('PUT /v1/conversations/c1/read');
  });

  it('can be answered after joining, and moves to my own', async () => {
    http.add('Asha', [from('Asha', 'c1')]);
    await start();
    await open('Asha');
    find('.join').click();
    await settle();
    expect(names()).toEqual(['Asha']);
    expect(find('.tab[aria-pressed=true]').textContent).toBe('Mine');
    expect(unread('Asha').hidden).toBe(true);
    expect(http.calls).toContain('PUT /v1/conversations/c1/read');
    await write('How can I help?');
    expect(bubbles()).toContain('How can I help?');
    expect(row('Asha').querySelector('.last')!.textContent).toBe('You: How can I help?');
    socket().receive('new-message', from('Asha', 'c1', { id: 'm-seen' }));
    expect(socket().payloads('message-read')).toEqual([{ messageId: 'm-seen' }]);
  });

  it('counts a message as read only when the agent can see it', async () => {
    http.add('Asha', [from('Asha', 'c1')], [RAVI]);
    http.add('Bela', [from('Bela', 'c2')], [RAVI]);
    await start();
    await tab('Mine');
    await open('Asha');
    socket().receive('new-message', from('Bela', 'c2', { id: 'm-other-chat' }));
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    socket().receive('new-message', from('Asha', 'c1', { id: 'm-hidden-tab' }));
    await settle();
    expect(socket().payloads('message-read')).toEqual([]);
    expect(socket().payloads('message-ack')).toEqual([{ messageId: 'm-other-chat' }, { messageId: 'm-hidden-tab' }]);
    expect(unread('Asha').textContent).toBe('1 new');
    http.calls.length = 0;
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(http.calls).toEqual(['PUT /v1/conversations/c1/read']);
    expect(unread('Asha').hidden).toBe(true);
  });

  it('stays joined when an answer from before arrives late', async () => {
    const chat = http.add('Asha', [from('Asha', 'c1')]);
    await start();
    const before = Response.json({ data: http.item(chat) });
    let arrive = () => {};
    http.fetch.mockImplementationOnce(() => new Promise((resolve) => (arrive = () => resolve(before))));
    await open('Asha');
    find('.join').click();
    await settle();
    arrive();
    await settle();
    expect(find('.composer').hidden).toBe(false);
    expect(row('Asha').querySelector('.with')!.textContent).toBe('With you');
  });

  it('says so when joining fails, and can be tried again', async () => {
    http.add('Asha', [from('Asha', 'c1')]);
    await start();
    await open('Asha');
    http.isDown = true;
    find('.join').click();
    await settle();
    expect(find('.offer p').textContent).toContain('did not work');
    http.isDown = false;
    find('.join').click();
    await settle();
    expect(find('.composer').hidden).toBe(false);
  });

  it('never gets the answer written for another customer', async () => {
    http.add('Asha', [from('Asha', 'c1')], [RAVI]);
    http.add('Bela', [from('Bela', 'c2')], [RAVI]);
    await start();
    await tab('Mine');
    await open('Asha');
    const input = find<HTMLTextAreaElement>('textarea');
    input.value = 'Half an answer for Asha';
    input.dispatchEvent(new Event('input'));
    await open('Bela');
    expect(find<HTMLTextAreaElement>('textarea').value).toBe('');
    expect(bubbles()).toHaveLength(1);
    await write('For Bela');
    expect(socket().payloads('send-message')).toMatchObject([{ conversationId: 'c2', body: 'For Bela' }]);
    await open('Asha');
    expect(find<HTMLTextAreaElement>('textarea').value).toBe('Half an answer for Asha');
  });

  it('sends what was written offline to the right customer, also when another chat is open', async () => {
    http.add('Asha', [from('Asha', 'c1')], [RAVI]);
    http.add('Bela', [from('Bela', 'c2')], [RAVI]);
    await start();
    await tab('Mine');
    await open('Asha');
    socket().disconnect();
    await write('Written offline');
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);
    await open('Bela');
    window.dispatchEvent(new Event('online'));
    await settle();
    expect(socket().payloads('send-message')).toMatchObject([{ conversationId: 'c1', body: 'Written offline' }]);
  });

  it('shows ticks, typing and whether the customer is online', async () => {
    http.add('Asha', [from('Asha', 'c1')], [RAVI]);
    await start();
    await tab('Mine');
    socket().answers['join-conversation'] = () => ({ data: { presence: [{ userId: 'asha', online: true }] } });
    await open('Asha');
    expect(find('.thread .status').textContent).toBe('Online');
    await write('Hello');
    const { id } = http.chats[0].messages.at(-1)!;
    socket().receive('message-delivered', { conversationId: 'c1', messageId: id, deliveredAt: 'x' });
    await settle();
    expect(find('.tick').title).toBe('Delivered');
    socket().receive('conversation-read', { conversationId: 'c1', readBy: 'asha', readAt: '2030-01-01T00:00:00.000Z' });
    socket().receive('user-typing', { conversationId: 'c1', userId: 'asha', isTyping: true });
    socket().receive('user-presence', { userId: 'asha', online: false });
    await settle();
    expect(find('.tick').title).toBe('Read');
    expect(find('.typing').textContent).toBe('Typing…');
    expect(find('.thread .status').textContent).toBe('Not online');
  });

  it('can be closed again', async () => {
    http.add('Asha', [from('Asha', 'c1')]);
    await start();
    await open('Asha');
    find('.back').click();
    await settle();
    expect(find('.thread .note').textContent).toBe('Choose a chat to read it.');
    expect(socket().payloads('leave-conversation')).toEqual([{ conversationId: 'c1' }]);
  });
});
