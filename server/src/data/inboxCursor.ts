import { isObjectIdString } from '../utils/ids';

/** Where an inbox page ended. Two parts, because two conversations can share the same moment. */
export type InboxPosition = { lastActivityAt: Date; id: string };

export const encodeInboxCursor = ({ lastActivityAt, id }: InboxPosition): string =>
  `${lastActivityAt.getTime()}_${id}`;

export function decodeInboxCursor(cursor: string): InboxPosition | null {
  const [time, id, ...rest] = cursor.split('_');
  const lastActivityAt = new Date(/^\d+$/.test(time) ? Number(time) : NaN);
  if (rest.length || !isObjectIdString(id) || Number.isNaN(lastActivityAt.getTime())) return null;
  return { lastActivityAt, id };
}
