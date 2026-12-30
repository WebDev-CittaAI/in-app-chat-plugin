import { canTick, ROLES, type Role } from '../identity/roles';
import { findParticipant, requireParticipant } from './access';
import type { SiteContext } from './siteContext';

/** The catch-up tells senders only about messages this recent. Older ones are marked quietly. */
export const DELIVERY_NOTICE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

const tickableSenders = (reader: Role): Role[] => ROLES.filter((sender) => canTick(reader, sender));

/**
 * Records that this person received or read one message, and tells the sender the first time.
 * Only someone taking part counts: staff merely looking at a conversation never tick it.
 * Anything else is ignored, because clients send receipts without waiting for an answer.
 */
export async function recordReceipt(ctx: SiteContext, kind: 'delivered' | 'read', messageId: string): Promise<void> {
  const { me, data, channel } = ctx;
  const message = await data.messages.findById(messageId);
  if (!message || message.senderId === me.userId) return;
  const conversation = await data.conversations.findById(message.conversationId.toString());
  if (!conversation || !findParticipant(conversation, me.userId)) return;

  if (kind === 'read') await data.conversations.markReadUpTo(conversation._id, me.userId, message.createdAt);
  if (!canTick(me.role, message.senderRole)) return;
  const at = new Date();
  if (!(await data.messages.recordReceipt(message._id, kind, at))) return; // already recorded

  const event = { conversationId: conversation._id.toString(), messageId };
  const sender = { userIds: [message.senderId] };
  if (kind === 'read') channel.send(sender, 'message-read', { ...event, readAt: at.toISOString() });
  else channel.send(sender, 'message-delivered', { ...event, deliveredAt: at.toISOString() });
}

/** Marks everything so far as read by this person. */
export async function markConversationRead(ctx: SiteContext, conversationId: string): Promise<{ readAt: string }> {
  const { me, data, channel } = ctx;
  const conversation = await requireParticipant(ctx, conversationId);
  const at = new Date();
  const senderRoles = tickableSenders(me.role);
  await data.conversations.markReadUpTo(conversation._id, me.userId, at);
  await data.messages.markAllRead(
    { conversationIds: [conversation._id], readerId: me.userId, senderRoles, upTo: at },
    at,
  );

  // The people whose messages were just ticked, and this person's other tabs.
  const userIds = conversation.participants
    .filter((p) => p.userId === me.userId || senderRoles.includes(p.role))
    .map((p) => p.userId);
  const readAt = at.toISOString();
  channel.send({ userIds }, 'conversation-read', { conversationId, readBy: me.userId, readAt });
  return { readAt };
}

/** Someone just came online: everything that was waiting for them is now delivered. */
export async function deliverWaitingMessages(ctx: SiteContext): Promise<void> {
  const { me, data, channel } = ctx;
  const conversations = await data.conversations.findPeersOf(me.userId);
  if (conversations.length === 0) return;
  const waiting = await data.messages.findUndelivered({
    conversationIds: conversations.map((c) => c._id),
    readerId: me.userId,
    senderRoles: tickableSenders(me.role),
  });
  if (waiting.length === 0) return;

  const at = new Date();
  await data.messages.markDelivered(waiting.map((m) => m._id), at);
  for (const message of waiting) {
    if (at.getTime() - message.createdAt.getTime() > DELIVERY_NOTICE_WINDOW_MS) continue;
    channel.send({ userIds: [message.senderId] }, 'message-delivered', {
      conversationId: message.conversationId.toString(),
      messageId: message._id.toString(),
      deliveredAt: at.toISOString(),
    });
  }
}
