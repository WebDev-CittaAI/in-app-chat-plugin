import type { SiteId } from '../data/siteId';

/** One person on one site. A user id alone is not enough: two sites can both have a user "42". */
export type Person = { siteId: SiteId; userId: string };

/**
 * The key for anything held in memory per person. A site id is always 24 characters, so two
 * different people can never produce the same key.
 */
export const personKey = ({ siteId, userId }: Person): string => `${siteId}:${userId}`;
