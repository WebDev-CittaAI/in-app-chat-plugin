import { Types } from 'mongoose';
import { ConversationModel, type ConversationRecord, type Participant } from './conversationModel';
import type { InboxPosition } from './inboxCursor';
import type { SiteId } from './siteId';

type NewConversation = {
  createdBy: Participant;
  subject: string | null;
  clientConversationId?: string;
};

type InboxQuery = {
  /** Only conversations this person takes part in. Left out for staff, who see the whole site. */
  participantId?: string;
  /** Only conversations no agent or admin has joined. */
  isWaiting?: boolean;
  before?: InboxPosition | null;
  limit: number;
};

/** One site's conversations. Every query names the site, and it always goes last so it wins. */
export class ConversationRepository {
  private readonly siteId: Types.ObjectId;

  constructor(siteId: SiteId) {
    this.siteId = new Types.ObjectId(siteId);
  }

  async create({ createdBy, subject, clientConversationId }: NewConversation): Promise<ConversationRecord> {
    const conversation = await ConversationModel.create({
      subject,
      createdBy: createdBy.userId,
      ...(clientConversationId ? { clientConversationId } : {}),
      participants: [createdBy],
      isWaiting: true, // only members start conversations
      lastActivityAt: createdBy.joinedAt,
      siteId: this.siteId,
    });
    return conversation.toObject();
  }

  findById(id: string): Promise<ConversationRecord | null> {
    return ConversationModel.findOne({ _id: id, siteId: this.siteId }).lean<ConversationRecord>().exec();
  }

  findByClientId(createdBy: string, clientConversationId: string): Promise<ConversationRecord | null> {
    return ConversationModel.findOne({ createdBy, clientConversationId, siteId: this.siteId })
      .lean<ConversationRecord>()
      .exec();
  }

  /** Newest activity first. */
  findInbox({ participantId, isWaiting, before, limit }: InboxQuery): Promise<ConversationRecord[]> {
    return ConversationModel.find({
      ...(participantId === undefined ? {} : { 'participants.userId': participantId }),
      ...(isWaiting ? { isWaiting } : {}),
      ...(before ? olderThan(before) : {}),
      siteId: this.siteId,
    })
      .sort({ lastActivityAt: -1, _id: -1 })
      .limit(limit)
      .lean<ConversationRecord[]>()
      .exec();
  }

  /** Every conversation this person takes part in, with only the fields presence and delivery need. */
  findPeersOf(userId: string): Promise<Pick<ConversationRecord, '_id' | 'participants'>[]> {
    return ConversationModel.find({ 'participants.userId': userId, siteId: this.siteId }, { participants: 1 })
      .lean<Pick<ConversationRecord, '_id' | 'participants'>[]>()
      .exec();
  }

  /** Adds an agent or admin. Null when they were already in it (or it does not exist). */
  addStaff(id: Types.ObjectId, participant: Participant): Promise<ConversationRecord | null> {
    return ConversationModel.findOneAndUpdate(
      { _id: id, 'participants.userId': { $ne: participant.userId }, siteId: this.siteId },
      { $push: { participants: participant }, $set: { isWaiting: false } },
      { returnDocument: 'after' },
    )
      .lean<ConversationRecord>()
      .exec();
  }

  /** Moves a person's read position forward, never back. */
  async markReadUpTo(id: Types.ObjectId, userId: string, at: Date): Promise<void> {
    await ConversationModel.updateOne(
      { _id: id, 'participants.userId': userId, siteId: this.siteId },
      { $max: { 'participants.$.lastReadAt': at } },
    );
  }

  async recordActivity(id: Types.ObjectId, at: Date): Promise<void> {
    await ConversationModel.updateOne({ _id: id, siteId: this.siteId }, { $max: { lastActivityAt: at } });
  }
}

function olderThan({ lastActivityAt, id }: InboxPosition) {
  return { $or: [{ lastActivityAt: { $lt: lastActivityAt } }, { lastActivityAt, _id: { $lt: new Types.ObjectId(id) } }] };
}
