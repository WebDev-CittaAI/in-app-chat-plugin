import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { MAX_NAME_LENGTH, MAX_USER_ID_LENGTH } from '../config/limits';
import { findActiveSiteBySlug } from '../data/siteRepository';
import type { Identity, IdentityVerifier } from './identity';
import { ROLES } from './roles';

/** DEVELOPMENT ONLY. See config/env.ts for when this may be switched on. */
const ISSUER = 'in-app-chat-dev';
const ALGORITHM = 'HS256';
export const DEV_TOKEN_SECONDS = 15 * 60;

/** Printable text only: the id becomes part of room names, rate-limit keys and log lines. */
const userId = z.string().trim().min(1).max(MAX_USER_ID_LENGTH).regex(/^[^\p{C}]+$/u);

export const DevUserSchema = z.object({
  site: z.string().trim().min(1),
  userId,
  role: z.enum(ROLES),
  name: z.string().trim().min(1).max(MAX_NAME_LENGTH).optional(),
});
export type DevUser = z.output<typeof DevUserSchema>;

const ClaimsSchema = z.object({
  site: z.string(),
  sub: userId,
  role: z.enum(ROLES),
  name: z.string().max(MAX_NAME_LENGTH).optional(),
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
      if (!claims || !site) return null;
      return toIdentity(claims, site.id);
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

function toIdentity(claims: z.output<typeof ClaimsSchema>, siteId: Identity['siteId']): Identity {
  return { siteId, userId: claims.sub, role: claims.role, name: claims.name ?? null, expiresAt: claims.exp };
}
