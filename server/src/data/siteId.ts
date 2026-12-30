import { Types } from 'mongoose';
import { isObjectIdString } from '../utils/ids';

/** A site's id. Its own type, so a user id or any other string can't be passed by mistake. */
export type SiteId = string & { readonly __brand: 'SiteId' };

export function toSiteId(value: string | Types.ObjectId): SiteId {
  const text = value.toString();
  if (!isObjectIdString(text)) throw new Error('Not a site id');
  return text.toLowerCase() as SiteId;
}
