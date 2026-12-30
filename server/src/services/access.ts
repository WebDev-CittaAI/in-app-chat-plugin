import type { ConversationRecord, Participant } from '../data/conversationModel';
import { isStaff } from '../identity/roles';
import { ChatError } from '../utils/chatError';
import type { SiteContext } from './siteContext';

/**
 * Who may do what inside a site:
 *   - a member sees only conversations they take part in;
 *   - agents and admins see every conversation of their site;
 *   - writing always needs taking part, so staff join a conversation before they reply.
 */
export const findParticipant = (conversation: ConversationRecord, userId: string): Participant | undefined =>
  conversation.participants.find((p) => p.userId === userId);

/**
 * The conversation, if this person may see it. One that doesn't exist, belongs to another site or
 * is somebody else's gets the same answer, so ids can't be tested for existence.
 */
export async function requireVisible(ctx: SiteContext, conversationId: string): Promise<ConversationRecord> {
  const conversation = await ctx.data.conversations.findById(conversationId);
  if (!conversation || !(isStaff(ctx.me.role) || findParticipant(conversation, ctx.me.userId))) {
    throw new ChatError('NOT_FOUND', 'Conversation not found');
  }
  return conversation;
}

export async function requireParticipant(ctx: SiteContext, conversationId: string): Promise<ConversationRecord> {
  const conversation = await requireVisible(ctx, conversationId);
  if (!findParticipant(conversation, ctx.me.userId)) {
    throw new ChatError('FORBIDDEN', 'Join the conversation first');
  }
  return conversation;
}
