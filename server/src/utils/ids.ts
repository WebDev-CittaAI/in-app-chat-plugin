/**
 * Our own ids are 24-hex Mongo ObjectIds. This is a strict string test, not
 * Types.ObjectId.isValid: that also accepts any 12-character string, and an id from a client must
 * be a plain string because Mongoose reads `{ _id: { $ne: null } }` as a query operator.
 */
export const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;

export function isObjectIdString(value: unknown): value is string {
  return typeof value === 'string' && OBJECT_ID_PATTERN.test(value);
}
