import type { ConversationRecord, Participant } from '../data/conversationModel';
import { decodeInboxCursor, encodeInboxCursor } from '../data/inboxCursor';
import { isDuplicateKey } from '../data/mongoErrors';
import type { Identity } from '../identity/identity';
import { isStaff } from '../identity/roles';
import type { PresenceState } from '../live/presence';
import { toWireConversation, toWireMessage, type WireConversation, type WireMessage } from '../live/wireFormat';
import { ChatError } from '../utils/chatError';
import { findParticipant, requireVisible } from './access';
import type { SiteContext } from './siteContext';

export type StartConversation = { subject?: string; clientConversationId?: string };
export type StartResult = { conversation: WireConversation; isNew: boolean };
export type InboxItem = WireConversation & { lastMessage: WireMessage | null; unreadCount: number };
/** For staff: `waiting` has no agent yet, `mine` are the ones they joined. */
export type InboxFilter = 'waiting' | 'mine';
export type InboxRequest = { filter?: InboxFilter; cursor?: string; limit: number };
export type InboxPage = { items: InboxItem[]; nextCursor: string | null };
export type PresenceSnapshot = { userId: string } & PresenceState;

const asParticipant = ({ userId, role, name }: Identity): Participant => ({
  userId,
  role,
  name,
  joinedAt: new Date(),
  lastReadAt: null,
});

/** A member opens a conversation with the site's support. Retrying with the same id is safe. */
export async function startConversation(ctx: SiteContext, input: StartConversation): Promise<StartResult> {
  ctx.limit('startConversation');
  if (isStaff(ctx.me.role)) throw new ChatError('FORBIDDEN', 'Only members can start a conversation');
  const existing = await findStarted(ctx, input);
  if (existing) return { conversation: toWireConversation(existing), isNew: false };
  try {
    const { subject = null, clientConversationId } = input;
    const createdBy = asParticipant(ctx.me);
    const created = toWireConversation(await ctx.data.conversations.create({ createdBy, subject, clientConversationId }));
    ctx.channel.send({ userIds: [ctx.me.userId], staff: true }, 'conversation-created', created);
    return { conversation: created, isNew: true };
  } catch (err) {
    // Two attempts with the same id at the same moment: answer with the one that was stored.
    const winner = isDuplicateKey(err) ? await findStarted(ctx, input) : null;
    if (!winner) throw err;
    return { conversation: toWireConversation(winner), isNew: false };
  }
}

async function findStarted(ctx: SiteContext, { clientConversationId }: StartConversation) {
  if (!clientConversationId) return null;
  return ctx.data.conversations.findByClientId(ctx.me.userId, clientConversationId);
}

export async function listInbox(ctx: SiteContext, page: InboxRequest): Promise<InboxPage> {
  const before = page.cursor ? decodeInboxCursor(page.cursor) : null;
  if (page.cursor && !before) throw new ChatError('INVALID', 'Unknown cursor');
  const canSeeAll = isStaff(ctx.me.role) && page.filter !== 'mine';
  const participantId = canSeeAll ? undefined : ctx.me.userId;
  const isWaiting = page.filter === 'waiting';
  // One extra row tells us whether there is another page.
  const found = await ctx.data.conversations.findInbox({ participantId, isWaiting, before, limit: page.limit + 1 });
  const shown = found.slice(0, page.limit);
  const last = shown.at(-1);
  return {
    items: await withSummaries(ctx, shown),
    nextCursor:
      last && found.length > page.limit
        ? encodeInboxCursor({ lastActivityAt: last.lastActivityAt, id: last._id.toString() })
        : null,
  };
}

/** One conversation, as it looks in the inbox. */
export async function getConversation(ctx: SiteContext, conversationId: string): Promise<InboxItem> {
  const [item] = await withSummaries(ctx, [await requireVisible(ctx, conversationId)]);
  return item;
}

async function withSummaries(ctx: SiteContext, conversations: ConversationRecord[]): Promise<InboxItem[]> {
  const { userId } = ctx.me;
  const [newest, unread] = await Promise.all([
    ctx.data.messages.findNewest(conversations.map((c) => c._id)),
    ctx.data.messages.countUnread(
      userId,
      conversations.map((c) => ({ conversationId: c._id, lastReadAt: findParticipant(c, userId)?.lastReadAt ?? null })),
    ),
  ]);
  return conversations.map((conversation) => {
    const id = conversation._id.toString();
    const lastMessage = newest.get(id);
    return {
      ...toWireConversation(conversation),
      lastMessage: lastMessage ? toWireMessage(lastMessage) : null,
      unreadCount: unread.get(id) ?? 0,
    };
  });
}

/** An agent or admin becomes part of a conversation, which lets them reply. Safe to repeat. */
export async function joinAsStaff(ctx: SiteContext, conversationId: string): Promise<WireConversation> {
  const current = await requireVisible(ctx, conversationId);
  if (!isStaff(ctx.me.role)) throw new ChatError('FORBIDDEN', 'Only agents and admins can join a conversation');
  const joined = await ctx.data.conversations.addStaff(current._id, asParticipant(ctx.me));
  if (!joined) return toWireConversation(current); // already in it
  const conversation = toWireConversation(joined);
  ctx.channel.send(
    { userIds: joined.participants.map((p) => p.userId), conversationIds: [conversationId], staff: true },
    'participant-joined',
    { conversation, userId: ctx.me.userId },
  );
  return conversation;
}

/** Whether the other people in a conversation are online right now. */
export const presenceOfOthers = (ctx: SiteContext, conversation: ConversationRecord): PresenceSnapshot[] =>
  conversation.participants
    .filter((p) => p.userId !== ctx.me.userId)
    .map(({ userId }) => ({ userId, ...ctx.presenceOf(userId) }));
