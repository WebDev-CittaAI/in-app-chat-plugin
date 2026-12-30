import { afterEach, expect, it, vi } from 'vitest';
import { folderOf, optionsFromScript, readSettings } from '../src/settings';

afterEach(() => vi.unstubAllGlobals());
const SERVER = 'https://chat.test';

it('reads the script tag', () => {
  const script = document.createElement('script');
  expect(optionsFromScript(script)).toBeNull();
  Object.assign(script.dataset, { tokenUrl: '/chat-token', title: 'Shop', color: '#ff0000', position: 'left' });
  expect(readSettings(optionsFromScript(script)!, SERVER)).toMatchObject({ serverUrl: SERVER, title: 'Shop', color: '#ff0000', position: 'left' });
});

it('explains what is missing, and ignores a wrong color', () => {
  const warn = vi.spyOn(console, 'warn').mockReturnValue(undefined);
  expect(() => readSettings({}, SERVER)).toThrow('data-token-url');
  expect(() => readSettings({ tokenUrl: '/t' }, null)).toThrow('serverUrl');
  expect(readSettings({ tokenUrl: '/t', color: 'red;}' }, SERVER).color).toBe('#043282');
  expect(warn).toHaveBeenCalledTimes(1);
});

it.each<[number, unknown, string | null]>([
  [200, { token: 'abc' }, 'abc'],
  [200, {}, null],
  [401, {}, null],
  [403, {}, null],
])('an answer of %i with %o gives %o', async (status, body, expected) => {
  const fetch = vi.fn(async () => Response.json(body, { status }));
  vi.stubGlobal('fetch', fetch);
  expect(await readSettings({ tokenUrl: '/chat-token' }, SERVER).getToken()).toBe(expected);
  expect(fetch).toHaveBeenCalledWith('/chat-token', expect.objectContaining({ method: 'POST', credentials: 'include' }));
});

it('a broken website is not the same as nobody signed in', async () => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 500 }));
  await expect(readSettings({ tokenUrl: '/t' }, SERVER).getToken()).rejects.toThrow('500');
});

it.each([
  ['https://chat.test/widget.js', 'https://chat.test'],
  ['https://shop.test/chat/widget.js?v=2', 'https://shop.test/chat'],
])('finds the chat of the script %s', (script, folder) => {
  expect(folderOf(script)).toBe(folder);
});

it.each(['https://chat.test', 'https://chat.test/', 'https://shop.test/chat', 'https://shop.test/chat/'])('takes %s as the server', (serverUrl) => {
  expect(readSettings({ tokenUrl: '/t', serverUrl }, null).serverUrl).toBe(serverUrl.replace(/\/$/, ''));
});
