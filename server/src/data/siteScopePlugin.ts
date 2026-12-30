import { Schema, Types } from 'mongoose';
import type { Aggregate, Query } from 'mongoose';
import { isObjectIdString } from '../utils/ids';

/**
 * Site separation, enforced at the model. It adds a required, unchangeable `siteId` to a schema
 * and makes any query that does not name exactly one site THROW, so a forgotten filter is a loud
 * failure instead of a leak. The repositories in this folder add the filter; this is the safety net.
 */
const QUERIES = [
  'find', 'findOne', 'findOneAndUpdate', 'findOneAndReplace', 'findOneAndDelete',
  'updateOne', 'updateMany', 'replaceOne', 'deleteOne', 'deleteMany', 'countDocuments', 'distinct',
] as const;

export class MissingSiteError extends Error {
  constructor(operation: string) {
    super(`${operation} was called without a siteId`);
    this.name = 'MissingSiteError';
  }
}

/** One concrete id. An operator such as `{ $ne: null }` would match several sites. */
function isOneSite(value: unknown): boolean {
  return value instanceof Types.ObjectId || isObjectIdString(value);
}

export function siteScopePlugin(schema: Schema): void {
  schema.add({ siteId: { type: Schema.Types.ObjectId, ref: 'Site', required: true, immutable: true } });

  for (const operation of QUERIES) {
    schema.pre(operation, function (this: Query<unknown, unknown>) {
      if (!isOneSite(this.getFilter().siteId)) throw new MissingSiteError(operation);
    });
  }
  schema.pre('aggregate', function (this: Aggregate<unknown>) {
    const first = this.pipeline()[0] as { $match?: { siteId?: unknown } } | undefined;
    // Aggregations are not cast by Mongoose: a string here would silently match nothing.
    if (!(first?.$match?.siteId instanceof Types.ObjectId)) throw new MissingSiteError('aggregate');
  });
  // These can't be limited to one site at all, so they are never allowed.
  schema.pre('estimatedDocumentCount', () => {
    throw new MissingSiteError('estimatedDocumentCount');
  });
  schema.pre('bulkWrite', () => {
    throw new MissingSiteError('bulkWrite');
  });
}
