import type { SiteContext } from './siteContext';

/**
 * Tells the people who share a conversation with this person that they came online or went
 * offline. Never a broadcast to the whole site: strangers don't learn who else is there.
 */
export async function announcePresence(ctx: SiteContext): Promise<void> {
  const { userId } = ctx.me;
  const conversations = await ctx.data.conversations.findPeersOf(userId);
  const peers = conversations.flatMap((c) => c.participants.map((p) => p.userId)).filter((id) => id !== userId);
  const audience = { userIds: [...new Set(peers)], conversationIds: conversations.map((c) => c._id.toString()) };
  // Read now, not before the query: with a quick disconnect and reconnect, the last word is right.
  ctx.channel.send(audience, 'user-presence', { userId, ...ctx.presenceOf(userId) });
}
