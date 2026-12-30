import { Schema, Types, model } from 'mongoose';
import { MAX_NAME_LENGTH } from '../config/limits';

export const SITE_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

/** One client website. It has no siteId of its own: it IS the site. */
export type SiteRecord = {
  _id: Types.ObjectId;
  name: string;
  /** Short public name, such as "my-shop". */
  slug: string;
  /** The website addresses that may use this site's tokens. See identity/origins.ts. */
  allowedOrigins: string[];
  /** A switched-off site's users can no longer sign in. */
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
};

const SiteSchema = new Schema<SiteRecord>(
  {
    name: { type: String, required: true, trim: true, maxlength: MAX_NAME_LENGTH },
    slug: { type: String, required: true, unique: true, match: SITE_SLUG_PATTERN },
    allowedOrigins: { type: [String], default: [] },
    isActive: { type: Boolean, required: true, default: true },
  },
  { timestamps: true, collection: 'sites' },
);

export const SiteModel = model<SiteRecord>('Site', SiteSchema);
