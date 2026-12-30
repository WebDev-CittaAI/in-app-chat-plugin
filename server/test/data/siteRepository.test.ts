import { afterAll, beforeAll, expect, it } from 'vitest';
import { toSiteId } from '../../src/data/siteId';
import { SiteModel } from '../../src/data/siteModel';
import { ensureSite, findActiveSiteBySlug } from '../../src/data/siteRepository';
import { closeTestDatabase, openTestDatabase } from '../support/testDatabase';

beforeAll(openTestDatabase);
afterAll(closeTestDatabase);

it('creates a site once and leaves an existing one unchanged', async () => {
  const first = await ensureSite({ slug: 'shop', name: 'Shop' });
  expect(await ensureSite({ slug: 'shop', name: 'Other name' })).toEqual(first);
  expect(await findActiveSiteBySlug('shop')).toEqual(first);
});

it('does not find an unknown or switched-off site', async () => {
  const { id } = await ensureSite({ slug: 'closed', name: 'Closed' });
  await SiteModel.updateOne({ _id: id }, { isActive: false });
  expect(await findActiveSiteBySlug('closed')).toBeNull();
  expect(await findActiveSiteBySlug('nope')).toBeNull();
});

it('refuses a slug that is not URL-safe, and an id that is not one', async () => {
  await expect(ensureSite({ slug: 'Not OK!', name: 'x' })).rejects.toThrow();
  expect(() => toSiteId('site-a')).toThrow('Not a site id');
});
