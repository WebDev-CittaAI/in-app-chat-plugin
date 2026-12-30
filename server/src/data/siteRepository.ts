import { SiteModel, type SiteRecord } from './siteModel';
import { toSiteId, type SiteId } from './siteId';

export type Site = { id: SiteId; slug: string; name: string; isActive: boolean; allowedOrigins: string[] };
type NewSite = { slug: string; name: string; allowedOrigins?: string[] };

const toSite = ({ _id, slug, name, isActive, allowedOrigins }: SiteRecord): Site => ({
  id: toSiteId(_id),
  slug,
  name,
  isActive,
  allowedOrigins: allowedOrigins ?? [], // sites stored before this field existed
});

/** Throws a duplicate-key error when the slug is taken. */
export async function createSite({ slug, name, allowedOrigins = [] }: NewSite): Promise<Site> {
  return toSite((await SiteModel.create({ slug, name, allowedOrigins })).toObject());
}

/** Creates the site, or returns the existing one with the same slug unchanged. */
export async function ensureSite({ slug, name, allowedOrigins = [] }: NewSite): Promise<Site> {
  const site = await SiteModel.findOneAndUpdate(
    { slug: String(slug) },
    // The slug is repeated here because Mongoose validates the update, not the filter.
    { $setOnInsert: { slug, name, allowedOrigins } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  ).lean<SiteRecord>();
  return toSite(site!);
}

export async function findSiteBySlug(slug: string): Promise<Site | null> {
  const site = await SiteModel.findOne({ slug: String(slug) }).lean<SiteRecord>();
  return site && toSite(site);
}

export async function findActiveSiteBySlug(slug: string): Promise<Site | null> {
  const site = await findSiteBySlug(slug);
  return site?.isActive ? site : null;
}

export async function findActiveSiteById(id: SiteId): Promise<Site | null> {
  const site = await SiteModel.findOne({ _id: id, isActive: true }).lean<SiteRecord>();
  return site && toSite(site);
}

export async function findActiveSiteIds(ids: SiteId[]): Promise<Set<SiteId>> {
  const sites = await SiteModel.find({ _id: { $in: ids }, isActive: true }, { _id: 1 }).lean();
  return new Set(sites.map((site) => toSiteId(site._id)));
}

export async function updateSite(id: SiteId, changes: Partial<Pick<Site, 'allowedOrigins' | 'isActive'>>): Promise<void> {
  await SiteModel.updateOne({ _id: id }, { $set: changes });
}
