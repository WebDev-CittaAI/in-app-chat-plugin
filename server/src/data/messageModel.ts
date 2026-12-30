import { Schema, Types } from 'mongoose';
import { MAX_MESSAGE_LENGTH, MAX_NAME_LENGTH, MAX_USER_ID_LENGTH } from '../config/limits';
import { ROLES, type Role } from '../identity/roles';
import { siteScopePlugin } from './siteScopePlugin';
import { mongo } from './mongo';

export type MessageRecord = {
  _id: Types.ObjectId;
  siteId: Types.ObjectId;
  conversationId: Types.ObjectId;
  senderId: string;
  senderRole: Role;
  /** The sender's name when they sent it. */
  senderName: string | null;
  body: string;
  /** The sender's own id for this message, reused on every retry. */
  clientMessageId?: string;
  deliveredAt: Date | null;
  readAt: Date | null;
  createdAt: Date;
};

const MessageSchema = new Schema<MessageRecord>(
  {
    conversationId: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    senderId: { type: String, required: true, maxlength: MAX_USER_ID_LENGTH },
    senderRole: { type: String, enum: ROLES, required: true },
    senderName: { type: String, default: null, maxlength: MAX_NAME_LENGTH },
    body: { type: String, required: true, maxlength: MAX_MESSAGE_LENGTH },
    clientMessageId: { type: String },
    deliveredAt: { type: Date, default: null },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'in_app_chat_messages' },
);

MessageSchema.plugin(siteScopePlugin);
// History pages, the newest message per conversation, and unread counts.
MessageSchema.index({ siteId: 1, conversationId: 1, createdAt: -1, _id: -1 });
// Messages still waiting to be delivered to someone who was offline.
MessageSchema.index({ siteId: 1, conversationId: 1, deliveredAt: 1 });
// One stored message per sender per client id. The siteId matters: two sites may both have a
// user "42" whose browsers pick the same id.
MessageSchema.index(
  { siteId: 1, senderId: 1, clientMessageId: 1 },
  { unique: true, partialFilterExpression: { clientMessageId: { $type: 'string' } } },
);

export const MessageModel = mongo.model<MessageRecord>('Message', MessageSchema);
