import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SiteModel } from '../../src/data/siteModel';
import { ensureSite, type Site } from '../../src/data/siteRepository';
import { createDevTokens, DevUserSchema, type DevUser } from '../../src/identity/devTokens';
import { anyOf } from '../../src/identity/identity';
import { closeTestDatabase, openTestDatabase } from '../support/testDatabase';

const SECRET = 'test-only-secret-test-only-secret';
const tokens = createDevTokens(SECRET);
const user: DevUser = { site: 'shop', userId: 'u1', role: 'member', name: 'Asha' };
let site: Site;

beforeAll(async () => {
  await openTestDatabase();
  site = await ensureSite({ slug: 'shop', name: 'Shop' });
});
afterAll(closeTestDatabase);

describe('dev tokens', () => {
  it('turn back into the same person on the right site', async () => {
    expect(await tokens.verify(tokens.issue(user))).toEqual({
      siteId: site.id, userId: 'u1', role: 'member', name: 'Asha', expiresAt: expect.any(Number), keyId: null, allowedOrigins: [],
    });
  });

  it('last at most 15 minutes by default', async () => {
    const identity = await tokens.verify(tokens.issue(user));
    expect(identity!.expiresAt * 1000 - Date.now()).toBeLessThanOrEqual(15 * 60 * 1000);
  });

  const claims = { site: 'shop', sub: 'u1', role: 'member' };
  const signed = (body: object, options: jwt.SignOptions = {}, secret = SECRET) =>
    jwt.sign(body, secret, { issuer: 'in-app-chat-dev', expiresIn: 60, ...options });
  it.each<[string, () => string]>([
    ['garbage', () => 'garbage'],
    ['another secret', () => signed(claims, {}, 'another-secret')],
    ['another issuer', () => signed(claims, { issuer: 'other' })],
    ['another algorithm', () => signed(claims, { algorithm: 'HS512' })],
    ['no signature', () => jwt.sign(claims, '', { algorithm: 'none', issuer: 'in-app-chat-dev', expiresIn: 60 })],
    ['an expired token', () => signed(claims, { expiresIn: -1 })],
    ['no expiry', () => jwt.sign(claims, SECRET, { issuer: 'in-app-chat-dev' })],
    ['an unknown role', () => signed({ ...claims, role: 'owner' })],
    ['no user', () => signed({ ...claims, sub: '' })],
    ['an unknown site', () => signed({ ...claims, site: 'nope' })],
  ])('refuse %s', async (_label, make) => {
    expect(await tokens.verify(make())).toBeNull();
  });

  it('stop working when the site is switched off', async () => {
    const { id } = await ensureSite({ slug: 'closing', name: 'Closing' });
    const token = tokens.issue({ ...user, site: 'closing' });
    expect(await tokens.verify(token)).not.toBeNull();
    await SiteModel.updateOne({ _id: id }, { isActive: false });
    expect(await tokens.verify(token)).toBeNull();
  });

  it('refuse a user id with hidden control characters, but allow an email or a number', () => {
    expect(DevUserSchema.safeParse({ ...user, userId: 'a\u0000b' }).success).toBe(false);
    expect(DevUserSchema.safeParse({ ...user, userId: 'asha.k@example.com' }).success).toBe(true);
    expect(DevUserSchema.safeParse({ ...user, userId: '42' }).success).toBe(true);
  });
});

it('with no sign-in method set up, nobody gets in', async () => {
  expect(await anyOf([]).verify(tokens.issue(user))).toBeNull();
});
