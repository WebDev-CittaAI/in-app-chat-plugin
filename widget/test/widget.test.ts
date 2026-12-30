import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Widget } from '../src/widget';
import { FakeHttp, FakeSocket, message } from './support/fakeServer';
import { fakeToken } from './support/fakeToken';

let sockets: FakeSocket[] = [];
let http: FakeHttp;
let user: string | null;
let widget: Widget;
vi.mock('socket.io-client', () => ({
  io: () => {
    const socket = new FakeSocket();
    socket.answers['send-message'] = ({ body, clientMessageId }) => {
      const stored = message({ senderId: 'asha', senderRole: 'member', body, clientMessageId });
      http.messages.push(stored);
      return { data: { message: stored } };
    };
    sockets.push(socket);
    return socket;
  },
}));

beforeEach(() => {
  sockets = [];
  http = new FakeHttp();
  user = 'asha';
  sessionStorage.clear();
  vi.stubGlobal('fetch', http.fetch);
  widget = new Widget('https://chat.test');
});
afterEach(() => {
  widget.stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const host = () => document.querySelector<HTMLElement>('in-app-chat');
const find = <T extends HTMLElement>(selector: string) => host()!.shadowRoot!.querySelector<T>(selector)!;
const bubbles = () => [...host()!.shadowRoot!.querySelectorAll('.bubble')].map((b) => [...b.childNodes].find((n) => n.nodeType === 3)!.textContent);
const socket = () => sockets.at(-1)!;
const settle = () => new Promise((resolve) => setTimeout(resolve, 15));

async function start({ isOpen = true, options = {} } = {}) {
  widget.start({ getToken: async () => user && fakeToken({ sub: user }), ...options });
  await settle();
  if (isOpen) widget.open();
  await settle();
}
async function write(text: string) {
  const input = find<HTMLTextAreaElement>('textarea');
  input.value = text;
  input.dispatchEvent(new Event('input'));
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await settle();
}

describe('who sees the chat', () => {
  it('nobody who is not signed in', async () => {
    user = null;
    await start({ isOpen: false });
    expect(host()!.hidden).toBe(true);
    widget.open();
    expect(find('.panel').hidden).toBe(true);
  });

  it('nobody on a website that is not allowed', async () => {
    vi.spyOn(console, 'error').mockReturnValue(undefined);
    widget.start({ getToken: async () => fakeToken() });
    socket().refusals.push({ code: 'FORBIDDEN', message: 'not allowed' });
    await settle();
    expect(host()!.hidden).toBe(true);
  });

  it('a new person starts from empty, without a trace of the one before', async () => {
    http.messages = [message({ body: 'For Asha only' })];
    await start();
    expect(bubbles()).toEqual(['For Asha only']);
    http.messages = [];
    user = 'bela';
    socket().receive('auth-expired');
    socket().disconnect();
    await new Promise((resolve) => setTimeout(resolve, 2100));
    widget.open();
    await settle();
    expect(document.querySelectorAll('in-app-chat')).toHaveLength(1);
    expect(bubbles()).toEqual([]);
    expect(sockets[0].connected).toBe(false);
  });

  it('stop removes everything', async () => {
    await start();
    widget.stop();
    expect(host()).toBeNull();
    expect(socket().connected).toBe(false);
    expect(sessionStorage.length).toBe(0);
  });
});

describe('messages', () => {
  it('shows the greeting, then starts a conversation with the first message only', async () => {
    http.hasConversation = false;
    await start();
    expect(find('.greeting').hidden).toBe(false);
    expect(http.calls.filter((c) => c.startsWith('POST'))).toEqual([]);
    await write('  Hello  ');
    await write('Again');
    expect(http.calls.filter((c) => c.startsWith('POST'))).toHaveLength(1);
    expect(bubbles()).toEqual(['Hello', 'Again']);
    expect(find('.greeting').hidden).toBe(true);
  });

  it('shows code as plain text', async () => {
    http.messages = [message({ body: '<img src=x onerror=alert(1)>', senderName: '<b>Ravi</b>' })];
    await start();
    expect(bubbles()).toEqual(['<img src=x onerror=alert(1)>']);
    expect(host()!.shadowRoot!.querySelectorAll('img, b')).toHaveLength(0);
  });

  it('shows ticks as they come', async () => {
    await start();
    await write('Hello');
    const [{ id, createdAt }] = http.messages;
    const label = () => find('.mine .meta .sr').textContent;
    expect(label()).toBe('Sent');
    socket().receive('message-delivered', { messageId: id, deliveredAt: createdAt });
    await settle();
    expect(label()).toBe('Delivered');
    socket().receive('conversation-read', { conversationId: 'c1', readBy: 'ravi', readAt: createdAt });
    await settle();
    expect(label()).toBe('Read');
  });

  it('offers to try again or delete when a message is refused', async () => {
    await start();
    socket().answers['send-message'] = () => ({ error: { code: 'INVALID', message: 'No' } });
    await write('Hello');
    expect(find('.failed').textContent).toContain('Not sent');
    find('.failed button').click();
    await settle();
    find<HTMLButtonElement>('.failed button:last-child').click();
    await settle();
    expect(bubbles()).toEqual([]);
  });

  it('loads older messages on request', async () => {
    http.messages = Array.from({ length: 70 }, () => message());
    await start();
    expect(bubbles()).toHaveLength(50);
    find('.older').click();
    await settle();
    expect(bubbles()).toHaveLength(70);
    expect(find('.older').hidden).toBe(true);
  });

  it('after a break, gets everything it missed and sends what was waiting', async () => {
    http.messages = [message({ body: 'before' })];
    await start();
    socket().disconnect();
    await write('written offline');
    expect(find('.meta .sr').textContent).toBe('Sending');
    const missed = Array.from({ length: 160 }, () => message());
    http.messages.push(...missed);
    window.dispatchEvent(new Event('online'));
    socket().receive('new-message', missed[159]); // live, before the catch-up is done
    await settle();
    await settle();
    expect(bubbles()).toEqual(['before', ...missed.map((m) => m.body), 'written offline']);
  });

  it('repeats a message with the same id when the answer got lost', async () => {
    await start();
    const answer = socket().answers['send-message'];
    socket().answers['send-message'] = () => {
      socket().answers['send-message'] = answer;
      socket().disconnect();
      throw new Error('disconnected');
    };
    await write('Hello');
    window.dispatchEvent(new Event('online'));
    await settle();
    const [first, second] = socket().payloads('send-message');
    expect(second).toEqual(first);
    expect(first.clientMessageId).toMatch(/^[0-9a-f]{32}$/);
  });

  it('sends what was still waiting when the person went to another page', async () => {
    await start();
    socket().disconnect();
    await write('Bye');
    host()!.remove();
    widget = new Widget('https://chat.test');
    await start({ isOpen: false });
    expect(http.messages.map((m) => m.body)).toEqual(['Bye']);
    expect(sessionStorage.getItem('in-app-chat:unsent')).toBeNull();
  });

  it('never sends what somebody else wrote', async () => {
    await start();
    socket().disconnect();
    await write('From Asha');
    host()!.remove();
    user = 'bela';
    widget = new Widget('https://chat.test');
    await start();
    expect([http.messages, bubbles(), sessionStorage.getItem('in-app-chat:unsent')]).toEqual([[], [], null]);
  });

  it('keeps trying when the server has a problem', async () => {
    http.failures.push(500);
    await start({ isOpen: false });
    http.messages = [message()];
    widget.open();
    await settle();
    expect(bubbles()).toHaveLength(1);
  });

  it('uses a new token when the old one is refused over HTTP', async () => {
    http.failures.push(401);
    http.messages = [message()];
    await start();
    expect(bubbles()).toHaveLength(1);
  });
});

describe('unread messages', () => {
  it('are counted while closed and read when opened', async () => {
    http.unread = 2;
    await start({ isOpen: false });
    const incoming = message();
    http.messages = [incoming];
    socket().receive('new-message', incoming);
    socket().receive('new-message', incoming); // the same one twice
    await settle();
    expect(find('.badge').textContent).toBe('3');
    expect(find('.launcher').getAttribute('aria-label')).toBe('Chat with us, 3 new messages');
    expect(socket().payloads('message-ack')).toEqual([{ messageId: incoming.id }]);
    expect(http.calls.some((c) => c.includes('/messages'))).toBe(false); // not loaded for every page view
    widget.open();
    await settle();
    expect(http.calls).toContain('PUT /v1/conversations/c1/read');
    widget.close();
    await settle();
    expect(find('.badge').hidden).toBe(true);
  });

  it('are read at once while open, and announced to screen readers', async () => {
    await start();
    const incoming = message({ body: 'Hi Asha' });
    socket().receive('new-message', incoming);
    await settle();
    expect(socket().payloads('message-read')).toEqual([{ messageId: incoming.id }]);
    expect(find('[aria-live]').textContent).toBe('Ravi: Hi Asha');
  });

  it('disappear when read in another tab', async () => {
    http.unread = 1;
    await start({ isOpen: false });
    socket().receive('conversation-read', { conversationId: 'c1', readBy: 'asha', readAt: '' });
    await settle();
    expect(find('.badge').hidden).toBe(true);
  });
});

describe('the other side', () => {
  it('shows typing and online, only for this conversation', async () => {
    await start();
    socket().receive('user-presence', { userId: 'ravi', online: true });
    socket().receive('user-typing', { conversationId: 'c1', userId: 'ravi', isTyping: true });
    await settle();
    expect([find('.status').textContent, find('.typing').textContent]).toEqual(['Online', 'Typing…']);
    socket().receive('new-message', message());
    socket().receive('user-typing', { conversationId: 'other', userId: 'x', isTyping: true });
    await settle();
    expect(find('.typing').textContent).toBe('');
    socket().disconnect();
    await settle();
    expect(find('.status').textContent).toContain('No connection');
  });

  it('hears that I am typing once, and that I stopped', async () => {
    await start();
    const input = find<HTMLTextAreaElement>('textarea');
    for (const value of ['H', 'He', 'Hel']) {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    await write('Hello');
    expect(socket().payloads('typing').map((p) => p.isTyping)).toEqual([true, false]);
  });

  it('ignores messages of another conversation', async () => {
    await start();
    socket().receive('new-message', message({ conversationId: 'c2' }));
    await settle();
    expect(bubbles()).toEqual([]);
  });

  it('a conversation started in another tab appears here', async () => {
    http.hasConversation = false;
    await start();
    socket().receive('conversation-created', { id: 'c1' });
    socket().receive('participant-joined', { conversation: { id: 'c1' }, userId: 'ravi' });
    await settle();
    expect(socket().payloads('join-conversation')).toEqual([{ conversationId: 'c1' }]);
    expect(find('.status').textContent).toBe('Online');
  });
});

describe('keyboard', () => {
  it('Escape closes, and website shortcuts do not fire while writing', async () => {
    await start();
    const shortcut = vi.fn();
    document.addEventListener('keydown', shortcut);
    const press = (key: string, more = {}) =>
      find('textarea').dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, ...more }));
    press('s');
    find<HTMLTextAreaElement>('textarea').value = 'にほん';
    press('Enter', { isComposing: true });
    press('Enter', { shiftKey: true });
    expect(socket().payloads('send-message')).toEqual([]);
    press('Escape');
    document.removeEventListener('keydown', shortcut);
    expect(shortcut).not.toHaveBeenCalled();
    expect(find('.panel').hidden).toBe(true);
    expect(host()!.shadowRoot!.activeElement).toBe(find('.launcher'));
  });

  it('a chat left open is open on the next page, without taking the focus', async () => {
    await start();
    sockets[0].disconnect();
    host()!.remove(); // the page is gone, but nobody signed out
    widget = new Widget('https://chat.test');
    await start({ isOpen: false });
    expect(find('.panel').hidden).toBe(false);
    expect(host()!.shadowRoot!.activeElement).toBeNull();
  });
});
