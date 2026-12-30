import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { findActiveKey, saveKey, type StoredKey } from '../data/siteKeyRepository';
import { findActiveSiteById } from '../data/siteRepository';
import type { SiteId } from '../data/siteId';
import type { IdentityVerifier } from './identity';
import type { SecretBox } from './secretBox';
import { NameSchema, RoleSchema, UserIdSchema } from './userClaims';

export const TOKEN_AUDIENCE = 'in-app-chat';
export const MAX_TOKEN_SECONDS = 15 * 60;
/** How far ahead a website's clock may be. */
const CLOCK_SKEW_SECONDS = 60;
const ALGORITHM = 'HS256';
const SECRET_BYTES = 32;
const KEY_ID_BYTES = 12;
const KEY_ID_PATTERN = /^key_[0-9a-f]{24}$/;
const MS_PER_SECOND = 1000;

/** Unknown claims are dropped, so a `site` or `siteId` in a token means nothing. */
const ClaimsSchema = z.object({
  sub: UserIdSchema,
  role: RoleSchema,
  name: NameSchema.nullish(),
  iat: z.number().int(),
  exp: z.number().int(),
});
type Claims = z.output<typeof ClaimsSchema>;

/** Ties an encrypted secret to its key and site, so swapping database rows can't move it. */
const boundTo = ({ siteId, keyId }: Pick<StoredKey, 'siteId' | 'keyId'>): string => `${siteId}:${keyId}`;

export const openSecret = (box: SecretBox, key: StoredKey): string => box.open(key.sealedSecret, boundTo(key));

/** Makes a key for a site. This is the only time the secret can be read. */
export async function createSiteKey(box: SecretBox, siteId: SiteId): Promise<{ keyId: string; secret: string }> {
  const keyId = `key_${randomBytes(KEY_ID_BYTES).toString('hex')}`;
  const secret = randomBytes(SECRET_BYTES).toString('base64url');
  await saveKey({ siteId, keyId, sealedSecret: box.seal(secret, boundTo({ siteId, keyId })) });
  return { keyId, secret };
}

/**
 * Tokens signed by a website's own backend. The site is the one that owns the key whose secret
 * matches the signature. Keys and sites are read from the database every time, because another
 * process (the command-line tool) can switch them off at any moment.
 */
export function createSiteTokens(box: SecretBox): IdentityVerifier {
  return {
    async verify(token) {
      const keyId = readKeyId(token);
      const key = keyId && (await findActiveKey(keyId));
      if (!key) return null;
      const claims = readClaims(token, openSecret(box, key));
      const site = claims && (await findActiveSiteById(key.siteId));
      if (!site) return null;
      return {
        siteId: site.id,
        userId: claims.sub,
        role: claims.role,
        name: claims.name ?? null,
        expiresAt: claims.exp,
        keyId: key.keyId,
        allowedOrigins: site.allowedOrigins,
      };
    },
  };
}

/** Not trusted yet: it only says which secret to check the signature with. */
function readKeyId(token: string): string | null {
  try {
    const keyId: unknown = jwt.decode(token, { complete: true })?.header.kid;
    return typeof keyId === 'string' && KEY_ID_PATTERN.test(keyId) ? keyId : null;
  } catch {
    return null;
  }
}

function readClaims(token: string, secret: string): Claims | null {
  try {
    const verified = jwt.verify(token, secret, { algorithms: [ALGORITHM], audience: TOKEN_AUDIENCE });
    const claims = ClaimsSchema.safeParse(verified).data;
    return claims && isShortLived(claims) ? claims : null;
  } catch {
    return null; // bad signature, wrong algorithm or audience, expired or malformed
  }
}

/** Without the check on `iat`, a start date far in the future would allow a token for years. */
function isShortLived({ iat, exp }: Claims): boolean {
  const now = Date.now() / MS_PER_SECOND;
  return exp - iat <= MAX_TOKEN_SECONDS && iat <= now + CLOCK_SKEW_SECONDS;
}
