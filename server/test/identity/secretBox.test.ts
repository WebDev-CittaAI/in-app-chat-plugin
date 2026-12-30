import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createSecretBox } from '../../src/identity/secretBox';

const box = createSecretBox(randomBytes(32));

describe('secret box', () => {
  it('opens what it sealed, and never seals the same way twice', () => {
    const [one, two] = [box.seal('secret', 'k'), box.seal('secret', 'k')];
    expect(one).not.toBe(two);
    expect([box.open(one, 'k'), box.open(two, 'k')]).toEqual(['secret', 'secret']);
    expect(one).not.toContain('secret');
  });

  it('refuses another master key, another owner, changed data and a cut-off tag', () => {
    const sealed = box.seal('secret', 'site-a:key');
    const [version, iv, tag, data] = sealed.split('.');
    const flipped = Buffer.from(data, 'base64url');
    flipped[0] ^= 1;
    const shortTag = Buffer.from(tag, 'base64url').subarray(0, 4).toString('base64url');
    expect(() => createSecretBox(randomBytes(32)).open(sealed, 'site-a:key')).toThrow('could not be opened');
    expect(() => box.open(sealed, 'site-b:key')).toThrow('could not be opened');
    expect(() => box.open([version, iv, tag, flipped.toString('base64url')].join('.'), 'site-a:key')).toThrow('could not be opened');
    expect(() => box.open([version, iv, shortTag, data].join('.'), 'site-a:key')).toThrow('could not be opened');
    expect(() => box.open('v9.a.b.c', 'k')).toThrow('unknown format');
  });
});
