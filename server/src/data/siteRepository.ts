import { SiteModel } from './siteModel';
import { toSiteId, type SiteId } from './siteId';

export type Site = { id: SiteId; slug: string; name: string };

/** Creates the site, or returns the existing one with the same slug unchanged. */
export async function ensureSite(input: { slug: string; name: string }): Promise<Site> {
  const site = await SiteModel.findOneAndUpdate(
    { slug: String(input.slug) },
    // The slug is repeated here because Mongoose validates the update, not the filter.
    { $setOnInsert: { slug: input.slug, name: input.name } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  ).lean();
  return { id: toSiteId(site._id), slug: site.slug, name: site.name };
}

export async function findActiveSiteBySlug(slug: string): Promise<Site | null> {
  const site = await SiteModel.findOne({ slug: String(slug), isActive: true }).lean();
  return site && { id: toSiteId(site._id), slug: site.slug, name: site.name };
}
