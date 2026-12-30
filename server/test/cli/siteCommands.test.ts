import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signChatToken } from '../../demo/websiteBackend';
import { runSiteCommand } from '../../src/cli/siteCommands';
import { findSiteBySlug } from '../../src/data/siteRepository';
import { createSecretBox } from '../../src/identity/secretBox';
import { createSiteTokens } from '../../src/identity/siteTokens';
import { closeTestDatabase, openTestDatabase } from '../support/testDatabase';

const masterKey = randomBytes(32);
const run = (line: string, settings = { masterKey: masterKey as Buffer | null, allowLocalOrigins: false }) =>
  runSiteCommand(line.split(' '), settings);

beforeAll(async () => {
  await openTestDatabase();
  await run('create-site --site shop --name Shop --origin https://shop.test');
});
afterAll(closeTestDatabase);

describe('the site tool', () => {
  it('creates a site and key whose tokens work until the key is switched off', async () => {
    const shown = await run('create-key --site shop');
    const keyId = /Key id: (\S+)/.exec(shown)![1];
    const secret = /Secret: (\S+)/.exec(shown)![1];
    const token = signChatToken({ id: 1, role: 'member', name: 'Asha' }, { keyId, secret });
    const { verify } = createSiteTokens(createSecretBox(masterKey));
    expect(await verify(token)).toMatchObject({ userId: '1', allowedOrigins: ['https://shop.test'] });

    expect(await run('list-keys --site shop')).toMatch(new RegExp(`${keyId}.*working`));
    await run(`switch-off-key --site shop --key ${keyId}`);
    expect(await verify(token)).toBeNull();
    const listed = await run('list-keys --site shop');
    expect(listed).toMatch(new RegExp(`${keyId}.*switched off`));
    expect(listed).not.toContain(secret);
    await expect(run(`switch-off-key --site shop --key ${keyId}`)).rejects.toThrow('no working key');
  });

  it('replaces the allowed addresses, and leaves them alone when one is wrong', async () => {
    await run('create-site --site moving --name Moving');
    await run('set-origins --site moving --origin https://one.test --origin https://two.test --origin https://one.test');
    await expect(run('set-origins --site moving --origin https://ok.test --origin https://*.test')).rejects.toThrow('wildcards');
    expect((await findSiteBySlug('moving'))!.allowedOrigins).toEqual(['https://one.test', 'https://two.test']);
  });

  it('switches a site off and on', async () => {
    await run('create-site --site toggled --name Toggled');
    await run('switch-off-site --site toggled');
    expect(await run('list-keys --site toggled')).toMatch(/switched off[^]*none/);
    await run('switch-on-site --site toggled');
    expect((await findSiteBySlug('toggled'))!.isActive).toBe(true);
  });

  it.each([
    ['', 'Usage'],
    ['constructor', 'Usage'],
    ['create-key', '--site is missing'],
    ['create-key --site nope', 'There is no site "nope"'],
    ['create-key --unknown x', 'unknown'],
    ['set-origins --site shop', '--origin is missing'],
    ['set-origins --site shop --origin http://localhost:5173', 'only allowed when'],
    ['create-site --site shop --name Again', 'already exists'],
    ['create-site --site Bad_Slug --name Bad', 'slug'],
    ['switch-off-key --site shop', '--key is missing'],
  ])('explains the mistake in "%s"', async (line, message) => {
    await expect(run(line)).rejects.toThrow(message);
  });

  it('needs the master key only to create keys', async () => {
    const settings = { masterKey: null, allowLocalOrigins: true };
    await expect(run('create-key --site shop', settings)).rejects.toThrow('SITE_KEYS_MASTER_KEY is not set');
    await expect(run('set-origins --site shop --origin http://localhost:5173', settings)).resolves.toContain('localhost');
  });
});
