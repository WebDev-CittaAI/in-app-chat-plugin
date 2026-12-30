import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import type { SiteId } from '../data/siteId';
import type { IdentityVerifier } from '../identity/identity';
import { NameSchema, RoleSchema, UserIdSchema } from '../identity/userClaims';
import type { ChatUser } from './websiteUser';

export const OWN_TOKEN_SECONDS = 10 * 60;
const ISSUER = 'in-app-chat-embedded';
const ALGORITHM = 'HS256';
const SECRET_BYTES = 32;

const ClaimsSchema = z.object({
  sub: UserIdSchema,
  role: RoleSchema,
  name: NameSchema.nullable(),
  /** The page address this token was given to. Null when it was not a browser. */
  origin: z.string().nullable(),
  exp: z.number().int(),
});

export type OwnTokens = IdentityVerifier & { issue(user: ChatUser, origin: string | null): string };

/**
 * Tokens for a chat inside a website's backend: the same process signs and checks them. The
 * secret is new at every start and never leaves the process, so there is none to set up or to
 * leak. After a restart the browsers simply ask for a new token.
 */
export function createOwnTokens(currentSite: () => SiteId): OwnTokens {
  const secret = randomBytes(SECRET_BYTES);
  return {
    issue({ userId: sub, role, name }, origin) {
      return jwt.sign({ sub, role, name, origin }, secret, { algorithm: ALGORITHM, issuer: ISSUER, expiresIn: OWN_TOKEN_SECONDS });
    },
    async verify(token) {
      const claims = readClaims(token, secret);
      if (!claims) return null;
      const { sub: userId, role, name, exp: expiresAt, origin } = claims;
      return { siteId: currentSite(), userId, role, name, expiresAt, keyId: null, allowedOrigins: origin ? [origin] : [] };
    },
  };
}

function readClaims(token: string, secret: Buffer): z.output<typeof ClaimsSchema> | null {
  try {
    return ClaimsSchema.safeParse(jwt.verify(token, secret, { algorithms: [ALGORITHM], issuer: ISSUER })).data ?? null;
  } catch {
    return null; // bad signature, from before a restart, expired or malformed
  }
}
