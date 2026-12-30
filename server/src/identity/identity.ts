import type { SiteId } from '../data/siteId';
import type { Role } from './roles';

/**
 * Who is calling, and for which site. It only ever comes from a verified token, never from a
 * request body, query or socket payload.
 */
export type Identity = {
  siteId: SiteId;
  /** The client website's own id for this person. Unique within the site, across all roles. */
  userId: string;
  role: Role;
  name: string | null;
  /** When the token stops being valid, in seconds since 1970. */
  expiresAt: number;
};

/**
 * Turns a token into an identity. This is the one place that knows how tokens work, so another
 * token scheme (such as one key per site) is another implementation of this interface.
 */
export type IdentityVerifier = {
  /** Null when the token is invalid, expired, or for a site that is unknown or switched off. */
  verify(token: string): Promise<Identity | null>;
};

/** Used when no token scheme is configured: nobody can sign in. */
export const rejectEveryone: IdentityVerifier = { verify: async () => null };
