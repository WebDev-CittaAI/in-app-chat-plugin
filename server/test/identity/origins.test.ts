import { describe, expect, it } from 'vitest';
import { isOriginAllowed, parseOrigin } from '../../src/identity/origins';

describe('parseOrigin', () => {
  it.each(['https://shop.example.com', 'https://shop.example.com:8443'])('accepts %s', (origin) =>
    expect(parseOrigin(origin, { allowLocal: false })).toBe(origin));

  it.each([
    'https://*.example.com', '*', '', 'null', 'shop.example.com', 'http://shop.example.com', 'ftp://shop.example.com',
    'https://shop.example.com/', 'https://shop.example.com/page', 'https://shop.example.com:443', 'https://Shop.example.com',
    'https://user@shop.example.com', 'http://localhost.evil.test', 'javascript:alert(1)',
  ])('refuses %o', (text) => expect(() => parseOrigin(text, { allowLocal: true })).toThrow());

  it('accepts localhost only in development', () => {
    expect(parseOrigin('http://localhost:5173', { allowLocal: true })).toBe('http://localhost:5173');
    expect(() => parseOrigin('http://localhost:5173', { allowLocal: false })).toThrow('only allowed when');
  });
});

describe('isOriginAllowed', () => {
  const allowed = ['https://a.test', 'http://localhost:5173'];
  it.each<[string | undefined, boolean, boolean]>([
    ['https://a.test', false, true],
    [undefined, false, true],
    ['null', true, false],
    ['', true, false],
    ['https://a.test.evil.test', true, false],
    ['https://sub.a.test', true, false],
    ['http://a.test', true, false],
    ['https://a.test:8443', true, false],
    ['http://localhost:5173', true, true],
    ['http://localhost:5173', false, false], // listed by mistake, but this is production
  ])('%o with localhost allowed: %o gives %o', (origin, allowLocal, expected) =>
    expect(isOriginAllowed(origin, { allowed, allowLocal })).toBe(expected));
});
