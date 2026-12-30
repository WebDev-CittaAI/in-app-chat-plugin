import { findNewestKey } from './data/siteKeyRepository';
import type { IdentityVerifier } from './identity/identity';
import { createSecretBox } from './identity/secretBox';
import { createSiteTokens, openSecret } from './identity/siteTokens';

/**
 * Null when there is no master key and no site keys either. Opens one stored secret first, so a
 * missing or wrong master key stops the server now instead of refusing every customer later.
 */
export async function setUpSiteTokens(masterKey: Buffer | null): Promise<IdentityVerifier | null> {
  const newest = await findNewestKey();
  if (!masterKey) {
    if (newest) throw new Error('This database has site keys, so SITE_KEYS_MASTER_KEY must be set');
    return null;
  }
  const box = createSecretBox(masterKey);
  if (newest) openSecret(box, newest);
  return createSiteTokens(box);
}
