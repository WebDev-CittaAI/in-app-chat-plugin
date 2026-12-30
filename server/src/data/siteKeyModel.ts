import { Schema, Types } from 'mongoose';
import { mongo } from './mongo';

/**
 * A key a website's backend signs its users' tokens with. Not site-scoped like messages are: the
 * key is what tells us the site, so it is looked up before any site is known.
 */
export type SiteKeyRecord = {
  _id: Types.ObjectId;
  siteId: Types.ObjectId;
  /** Public: every token names it. */
  keyId: string;
  /** The secret, encrypted (see identity/secretBox.ts). Never stored in the open. */
  sealedSecret: string;
  /** When it was switched off. Null while it works. */
  switchedOffAt: Date | null;
  createdAt: Date;
};

const SiteKeySchema = new Schema<SiteKeyRecord>(
  {
    siteId: { type: Schema.Types.ObjectId, ref: 'Site', required: true, immutable: true },
    keyId: { type: String, required: true, unique: true, immutable: true },
    sealedSecret: { type: String, required: true, immutable: true },
    switchedOffAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'in_app_chat_site_keys' },
);
SiteKeySchema.index({ siteId: 1, createdAt: 1 });

export const SiteKeyModel = mongo.model<SiteKeyRecord>('SiteKey', SiteKeySchema);
