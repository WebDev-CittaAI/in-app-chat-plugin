import type { SiteId } from './siteId';
import { toSiteId } from './siteId';
import { SiteKeyModel, type SiteKeyRecord } from './siteKeyModel';

export type StoredKey = { siteId: SiteId; keyId: string; sealedSecret: string };
/** What may be shown about a key. The secret is left out, even encrypted. */
export type KeySummary = { keyId: string; createdAt: Date; switchedOffAt: Date | null };

const toStoredKey = ({ siteId, keyId, sealedSecret }: SiteKeyRecord): StoredKey => ({
  siteId: toSiteId(siteId),
  keyId,
  sealedSecret,
});

export async function saveKey(key: StoredKey): Promise<void> {
  await SiteKeyModel.create(key);
}

export async function findActiveKey(keyId: string): Promise<StoredKey | null> {
  const key = await SiteKeyModel.findOne({ keyId: String(keyId), switchedOffAt: null }).lean<SiteKeyRecord>();
  return key && toStoredKey(key);
}

export async function findNewestKey(): Promise<StoredKey | null> {
  const key = await SiteKeyModel.findOne().sort({ _id: -1 }).lean<SiteKeyRecord>();
  return key && toStoredKey(key);
}

/** Oldest first. */
export async function listKeys(siteId: SiteId): Promise<KeySummary[]> {
  const keys = await SiteKeyModel.find({ siteId }, { keyId: 1, createdAt: 1, switchedOffAt: 1 })
    .sort({ createdAt: 1, _id: 1 })
    .lean<SiteKeyRecord[]>();
  return keys.map(({ keyId, createdAt, switchedOffAt }) => ({ keyId, createdAt, switchedOffAt }));
}

/** False when the site has no such working key. */
export async function switchOffKey(siteId: SiteId, keyId: string): Promise<boolean> {
  const filter = { siteId, keyId: String(keyId), switchedOffAt: null };
  return (await SiteKeyModel.updateOne(filter, { switchedOffAt: new Date() })).modifiedCount === 1;
}

export async function findActiveKeyIds(keyIds: string[]): Promise<Set<string>> {
  const keys = await SiteKeyModel.find({ keyId: { $in: keyIds }, switchedOffAt: null }, { keyId: 1 }).lean();
  return new Set(keys.map((key) => key.keyId));
}
