import { NameSchema, UserIdSchema } from '../identity/userClaims';
import type { Role } from '../identity/roles';

/** Who is signed in on the website, as the website's `getUser` returns it. */
export type WebsiteUser = {
  /** The website's own id for this person. Something like a MongoDB ObjectId works too. */
  id: string | number | { toHexString(): string };
  name?: string | null;
  /** True for support staff. They can read and answer every chat of the website. */
  isSupport?: boolean;
};
export type ChatUser = { userId: string; role: Role; name: string | null };

/** A mistake in the website's code. The message is for its developer, never for the browser. */
export class GetUserError extends Error {}

/**
 * Only things that are certainly an id. `String(value)` would accept anything, and turn every
 * plain object into "[object Object]": then all customers would be one person.
 */
function readId(id: unknown): string {
  if (typeof id === 'string' || Number.isSafeInteger(id)) return String(id);
  const toHexString = (id as { toHexString?: unknown } | null | undefined)?.toHexString;
  if (typeof toHexString === 'function') return String(toHexString.call(id));
  throw new GetUserError('getUser returned a user without a usable "id". It must be a string or a whole number');
}

/**
 * Customers and staff get their own prefix. Websites often number them separately, and without it
 * customer 5 would count as agent 5 and could read the chats that agent answered.
 */
export function toChatUser({ id, name, isSupport = false }: WebsiteUser): ChatUser {
  if (typeof isSupport !== 'boolean') throw new GetUserError('getUser must return "isSupport" as true or false');
  const userId = UserIdSchema.safeParse(readId(id)).data;
  if (!userId) throw new GetUserError('getUser returned an "id" that is empty or too long');
  return {
    userId: `${isSupport ? 'support' : 'customer'}:${userId}`,
    role: isSupport ? 'agent' : 'member',
    name: NameSchema.safeParse(name).data ?? null,
  };
}
