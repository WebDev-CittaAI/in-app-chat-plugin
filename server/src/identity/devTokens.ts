import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { findActiveSiteBySlug } from '../data/siteRepository';
import type { IdentityVerifier } from './identity';
import { NameSchema, RoleSchema, UserIdSchema } from './userClaims';

/** DEVELOPMENT ONLY. See config/env.ts for when this may be switched on. */
const ISSUER = 'in-app-chat-dev';
const ALGORITHM = 'HS256';
export const DEV_TOKEN_SECONDS = 15 * 60;

export const DevUserSchema = z.object({
  site: z.string().trim().min(1),
  userId: UserIdSchema,
  role: RoleSchema,
  name: NameSchema.optional(),
});
export type DevUser = z.output<typeof DevUserSchema>;

const ClaimsSchema = z.object({
  site: z.string(),
  sub: UserIdSchema,
  role: RoleSchema,
  name: NameSchema.optional(),
  exp: z.number(),
});

export type DevTokens = IdentityVerifier & { issue(user: DevUser, seconds?: number): string };

export function createDevTokens(secret: string): DevTokens {
  return {
    issue({ site, userId: sub, role, name }, seconds = DEV_TOKEN_SECONDS) {
      return jwt.sign({ site, sub, role, name }, secret, { algorithm: ALGORITHM, issuer: ISSUER, expiresIn: seconds });
    },
    async verify(token) {
      const claims = readClaims(token, secret);
      const site = claims && (await findActiveSiteBySlug(claims.site));
      if (!site) return null;
      const { sub: userId, role, name = null, exp: expiresAt } = claims;
      return { siteId: site.id, userId, role, name, expiresAt, keyId: null, allowedOrigins: site.allowedOrigins };
    },
  };
}

function readClaims(token: string, secret: string): z.output<typeof ClaimsSchema> | null {
  try {
    const claims = jwt.verify(token, secret, { algorithms: [ALGORITHM], issuer: ISSUER });
    return ClaimsSchema.safeParse(claims).data ?? null;
  } catch {
    return null; // bad signature, expired or malformed
  }
}
