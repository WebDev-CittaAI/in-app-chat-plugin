import type { ConversationRecord } from '../data/conversationModel';
import type { MessageRecord } from '../data/messageModel';
import { isDuplicateKey } from '../data/mongoErrors';
import { isStaff } from '../identity/roles';
import type { Audience } from '../live/siteChannel';
import { toWireMessage, type WireMessage } from '../live/wireFormat';
import { ChatError } from '../utils/chatError';
import { requireParticipant, requireVisible } from './access';
import type { SiteContext } from './siteContext';

export type SendMessage = { conversationId: string; body: string; clientMessageId?: string };
export type SendResult = { message: WireMessage; isDuplicate: boolean };
export type HistoryRequest = { before?: string; after?: string; limit: number };
export type HistoryPage = { items: WireMessage[]; hasMore: boolean; nextCursor: string | null };

/**
 * Stores a message, then tells everyone who should see it. A retry with the same clientMessageId
 * returns the stored message and tells nobody again.
 */
export async function sendMessage(ctx: SiteContext, input: SendMessage, fromSocketId?: string): Promise<SendResult> {
  const conversation = await requireParticipant(ctx, input.conversationId);
  const { message, isDuplicate } = await storeOnce(ctx, conversation, input);
  const wire = toWireMessage(message);
  if (isDuplicate) return { message: wire, isDuplicate };

  // The message is stored from here on, so nothing below may turn it into a failed send: the
  // person would send it again. This time only sorts the inbox.
  await ctx.data.conversations
    .recordActivity(conversation._id, message.createdAt)
    .catch((err) => console.error('[messages] could not update lastActivityAt:', err));
  ctx.channel.send({ ...audienceOf(conversation), exceptSocketId: fromSocketId }, 'new-message', wire);
  return { message: wire, isDuplicate };
}

type Stored = { message: MessageRecord; isDuplicate: boolean };

async function storeOnce(ctx: SiteContext, conversation: ConversationRecord, input: SendMessage): Promise<Stored> {
  const earlier = await findEarlierSend(ctx, input);
  if (earlier) return { message: earlier, isDuplicate: true };
  const { userId: senderId, role: senderRole, name: senderName } = ctx.me;
  const { body, clientMessageId } = input;
  try {
    const message = { conversationId: conversation._id, senderId, senderRole, senderName, body, clientMessageId };
    return { message: await ctx.data.messages.create(message), isDuplicate: false };
  } catch (err) {
    // Two attempts passed the check above together and the unique index let one in.
    const winner = isDuplicateKey(err) ? await findEarlierSend(ctx, input) : null;
    if (!winner) throw err;
    return { message: winner, isDuplicate: true };
  }
}

async function findEarlierSend(ctx: SiteContext, input: SendMessage): Promise<MessageRecord | null> {
  if (!input.clientMessageId) return null;
  const earlier = await ctx.data.messages.findByClientId(ctx.me.userId, input.clientMessageId);
  if (earlier && earlier.conversationId.toString() !== input.conversationId) {
    throw new ChatError('CONFLICT', 'This message id was already used in another conversation');
  }
  return earlier;
}

/**
 * Everyone in the conversation wherever they are on the website, plus staff who have it open.
 * Until an agent has joined, all of the site's staff get it, so no customer waits unnoticed.
 */
function audienceOf(conversation: ConversationRecord): Audience {
  return {
    userIds: conversation.participants.map((p) => p.userId),
    conversationIds: [conversation._id.toString()],
    staff: !conversation.participants.some((p) => isStaff(p.role)),
  };
}

/**
 * One page of messages, always oldest first. `before` goes back through history; `after` returns
 * what was missed while offline. Both take the id of a message the client already has.
 */
export async function listMessages(
  ctx: SiteContext,
  conversationId: string,
  { before, after, limit }: HistoryRequest,
): Promise<HistoryPage> {
  const conversation = await requireVisible(ctx, conversationId);
  const anchorId = after ?? before;
  const anchor = anchorId ? await ctx.data.messages.findById(anchorId) : null;
  if (anchorId && !anchor?.conversationId.equals(conversation._id)) throw new ChatError('INVALID', 'Unknown cursor');

  const direction = after ? 'after' : 'before';
  const found = await ctx.data.messages.findHistory({
    conversationId: conversation._id,
    direction,
    anchor,
    limit: limit + 1, // the extra row tells us whether there is another page
  });
  const items = found.slice(0, limit).map(toWireMessage);
  const hasMore = found.length > limit;
  const nextCursor = hasMore ? items[items.length - 1].id : null;
  return { items: direction === 'before' ? items.reverse() : items, hasMore, nextCursor };
}
