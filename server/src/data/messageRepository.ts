import { Types } from 'mongoose';
import type { Role } from '../identity/roles';
import { MessageModel, type MessageRecord } from './messageModel';
import type { SiteId } from './siteId';

export type NewMessage = Pick<MessageRecord, 'conversationId' | 'senderId' | 'senderRole' | 'senderName' | 'body'> & {
  clientMessageId?: string;
};

type HistoryQuery = {
  conversationId: Types.ObjectId;
  /** 'before' walks back through history, 'after' catches up on what was missed. */
  direction: 'before' | 'after';
  anchor?: MessageRecord | null;
  limit: number;
};

/** The messages one reader's receipts apply to. */
export type TickScope = {
  conversationIds: Types.ObjectId[];
  readerId: string;
  senderRoles: Role[];
  upTo?: Date;
};

export type UnreadQuery = { conversationId: Types.ObjectId; lastReadAt: Date | null };

/** One site's messages. Every query names the site, and it always goes last so it wins. */
export class MessageRepository {
  private readonly siteId: Types.ObjectId;

  constructor(siteId: SiteId) {
    this.siteId = new Types.ObjectId(siteId);
  }

  async create(message: NewMessage): Promise<MessageRecord> {
    const { clientMessageId, ...fields } = message;
    // Left out, not null, when absent: the unique index would treat two nulls as a clash.
    const created = await MessageModel.create({
      ...fields,
      ...(clientMessageId ? { clientMessageId } : {}),
      siteId: this.siteId,
    });
    return created.toObject();
  }

  findById(id: string): Promise<MessageRecord | null> {
    return MessageModel.findOne({ _id: id, siteId: this.siteId }).lean<MessageRecord>().exec();
  }

  findByClientId(senderId: string, clientMessageId: string): Promise<MessageRecord | null> {
    return MessageModel.findOne({ senderId, clientMessageId, siteId: this.siteId }).lean<MessageRecord>().exec();
  }

  /** Nearest to the anchor first: newest first for 'before', oldest first for 'after'. */
  findHistory({ conversationId, direction, anchor, limit }: HistoryQuery): Promise<MessageRecord[]> {
    const order = direction === 'before' ? -1 : 1;
    return MessageModel.find({
      conversationId,
      ...(anchor ? beyond(anchor, direction) : {}),
      siteId: this.siteId,
    })
      .sort({ createdAt: order, _id: order })
      .limit(limit)
      .lean<MessageRecord[]>()
      .exec();
  }

  /** Null when it was already recorded, so a repeated receipt never moves the time. */
  recordReceipt(id: Types.ObjectId, kind: 'delivered' | 'read', at: Date): Promise<MessageRecord | null> {
    const unrecorded = kind === 'read' ? { readAt: null } : { deliveredAt: null };
    return MessageModel.findOneAndUpdate({ _id: id, ...unrecorded, siteId: this.siteId }, receiptUpdate(kind, at), {
      returnDocument: 'after',
      updatePipeline: true,
    })
      .lean<MessageRecord>()
      .exec();
  }

  async markAllRead(scope: TickScope, at: Date): Promise<number> {
    const result = await MessageModel.updateMany(
      { ...ticksFilter(scope), readAt: null, siteId: this.siteId },
      receiptUpdate('read', at),
      { updatePipeline: true },
    );
    return result.modifiedCount;
  }

  findUndelivered(scope: TickScope): Promise<MessageRecord[]> {
    return MessageModel.find({ ...ticksFilter(scope), deliveredAt: null, siteId: this.siteId })
      .lean<MessageRecord[]>()
      .exec();
  }

  async markDelivered(ids: Types.ObjectId[], at: Date): Promise<void> {
    await MessageModel.updateMany({ _id: { $in: ids }, deliveredAt: null, siteId: this.siteId }, { deliveredAt: at });
  }

  /** The newest message of each conversation, keyed by conversation id. */
  async findNewest(conversationIds: Types.ObjectId[]): Promise<Map<string, MessageRecord>> {
    const rows = await MessageModel.aggregate<{ _id: Types.ObjectId; newest: MessageRecord }>([
      { $match: { siteId: this.siteId, conversationId: { $in: conversationIds } } },
      { $sort: { conversationId: 1, createdAt: -1, _id: -1 } },
      { $group: { _id: '$conversationId', newest: { $first: '$$ROOT' } } },
    ]);
    return new Map(rows.map((row) => [row._id.toString(), row.newest]));
  }

  /** How many messages from other people came after each read position, keyed by conversation id. */
  async countUnread(readerId: string, queries: UnreadQuery[]): Promise<Map<string, number>> {
    if (queries.length === 0) return new Map();
    const newerThanRead = queries.map(({ conversationId, lastReadAt }) => ({
      conversationId,
      ...(lastReadAt ? { createdAt: { $gt: lastReadAt } } : {}),
    }));
    const rows = await MessageModel.aggregate<{ _id: Types.ObjectId; unread: number }>([
      { $match: { siteId: this.siteId, senderId: { $ne: readerId }, $or: newerThanRead } },
      { $group: { _id: '$conversationId', unread: { $sum: 1 } } },
    ]);
    return new Map(rows.map((row) => [row._id.toString(), row.unread]));
  }
}

function beyond(anchor: MessageRecord, direction: 'before' | 'after') {
  const operator = direction === 'before' ? '$lt' : '$gt';
  return {
    $or: [
      { createdAt: { [operator]: anchor.createdAt } },
      { createdAt: anchor.createdAt, _id: { [operator]: anchor._id } },
    ],
  };
}

function ticksFilter({ conversationIds, readerId, senderRoles, upTo }: TickScope) {
  return {
    conversationId: { $in: conversationIds },
    senderId: { $ne: readerId },
    senderRole: { $in: senderRoles },
    ...(upTo ? { createdAt: { $lte: upTo } } : {}),
  };
}

/** Read implies delivered: a message opened before its delivery was recorded gets both times. */
function receiptUpdate(kind: 'delivered' | 'read', at: Date) {
  if (kind === 'delivered') return [{ $set: { deliveredAt: at } }];
  return [{ $set: { readAt: at, deliveredAt: { $ifNull: ['$deliveredAt', at] } } }];
}
