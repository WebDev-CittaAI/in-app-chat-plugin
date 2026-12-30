import { Schema, Types } from 'mongoose';
import { MAX_NAME_LENGTH, MAX_SUBJECT_LENGTH, MAX_USER_ID_LENGTH } from '../config/limits';
import { ROLES, type Role } from '../identity/roles';
import { siteScopePlugin } from './siteScopePlugin';
import { mongo } from './mongo';

export type Participant = {
  userId: string;
  role: Role;
  name: string | null;
  joinedAt: Date;
  /** Everything up to here is read by this person. Drives their unread count. */
  lastReadAt: Date | null;
};

export type ConversationRecord = {
  _id: Types.ObjectId;
  siteId: Types.ObjectId;
  subject: string | null;
  createdBy: string;
  /** The creator's own id for this conversation, so a retried create does not make a second one. */
  clientConversationId?: string;
  participants: Participant[];
  /** No agent or admin has joined yet. */
  isWaiting: boolean;
  /** Newest message, or the start of the conversation. The inbox is sorted by it. */
  lastActivityAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

const ParticipantSchema = new Schema<Participant>(
  {
    userId: { type: String, required: true, maxlength: MAX_USER_ID_LENGTH },
    role: { type: String, enum: ROLES, required: true },
    name: { type: String, default: null, maxlength: MAX_NAME_LENGTH },
    joinedAt: { type: Date, required: true },
    lastReadAt: { type: Date, default: null },
  },
  { _id: false },
);

const ConversationSchema = new Schema<ConversationRecord>(
  {
    subject: { type: String, default: null, trim: true, maxlength: MAX_SUBJECT_LENGTH },
    createdBy: { type: String, required: true, maxlength: MAX_USER_ID_LENGTH },
    clientConversationId: { type: String },
    participants: { type: [ParticipantSchema], required: true },
    isWaiting: { type: Boolean, required: true },
    lastActivityAt: { type: Date, required: true },
  },
  { timestamps: true, collection: 'in_app_chat_conversations' },
);

ConversationSchema.plugin(siteScopePlugin);
// Inbox: a member's own conversations, and all of a site's conversations for its staff.
ConversationSchema.index({ siteId: 1, 'participants.userId': 1, lastActivityAt: -1, _id: -1 });
ConversationSchema.index({ siteId: 1, lastActivityAt: -1, _id: -1 });
// Only the few that wait, so finding them stays quick when a site has a long history.
ConversationSchema.index(
  { siteId: 1, isWaiting: 1, lastActivityAt: -1, _id: -1 },
  { partialFilterExpression: { isWaiting: true } },
);
// Partial: conversations created without a client id are left out and never clash.
ConversationSchema.index(
  { siteId: 1, createdBy: 1, clientConversationId: 1 },
  { unique: true, partialFilterExpression: { clientConversationId: { $type: 'string' } } },
);

export const ConversationModel = mongo.model<ConversationRecord>('Conversation', ConversationSchema);
