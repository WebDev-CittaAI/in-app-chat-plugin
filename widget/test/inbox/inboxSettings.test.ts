import { beforeEach, describe, expect, it, vi } from 'vitest';
import { inboxOptionsFromScript, readInboxSettings } from '../../src/inbox/inboxSettings';

const getToken = async () => null;
const serverUrl = 'https://chat.test';
const inbox = document.createElement('div');

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '<div id="here"></div><p></p>';
});

describe('where the inbox goes', () => {
  it('into the chosen element', () => {
    readInboxSettings({ getToken, serverUrl, target: '#here' }, null).place(inbox);
    expect(inbox.parentElement!.id).toBe('here');
  });

  it('or where the script tag is', () => {
    const script = document.createElement('script');
    document.querySelector('p')!.before(script);
    readInboxSettings({ getToken, serverUrl }, script).place(inbox);
    expect(script.nextSibling).toBe(inbox);
  });

  it('or at the end of the page, when the script is in the head', () => {
    const script = document.createElement('script');
    document.head.append(script);
    readInboxSettings({ getToken, serverUrl }, script).place(inbox);
    expect(document.body.lastChild).toBe(inbox);
  });

  it('a target that is not there is explained', () => {
    expect(() => readInboxSettings({ getToken, serverUrl, target: '#nope' }, null)).toThrow('#nope');
  });
});

it('reads the script tag, and only starts by itself with a token address', () => {
  const script = document.createElement('script');
  expect(inboxOptionsFromScript(script)).toBeNull();
  Object.assign(script.dataset, { tokenUrl: '/t', height: '80vh', color: '#112233' });
  expect(inboxOptionsFromScript(script)).toMatchObject({ tokenUrl: '/t', height: '80vh', color: '#112233' });
});

it('uses the normal color instead of a broken one', () => {
  const warn = vi.spyOn(console, 'warn').mockReturnValue(undefined);
  expect(readInboxSettings({ getToken, serverUrl, color: 'red' }, null).color).toBe('#043282');
  expect(warn).toHaveBeenCalledOnce();
});
