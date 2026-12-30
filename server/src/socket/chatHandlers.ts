import { findParticipant, requireVisible } from '../services/access';
import { presenceOfOthers } from '../services/conversations';
import { sendMessage } from '../services/messages';
import { recordReceipt } from '../services/receipts';
import { ChatError } from '../utils/chatError';
import { ConversationIdSchema, MessageIdSchema, SendMessageSchema, TypingSchema } from '../utils/schemas';
import { onEvent, type Connection } from './onEvent';

/** Messages and receipts. */
export function registerMessageHandlers(connection: Connection): void {
  const { socket, ctx } = connection;

  onEvent(connection, { name: 'send-message', rule: 'sendMessage', schema: SendMessageSchema }, (payload) =>
    sendMessage(ctx, payload, socket.id));

  onEvent(connection, { name: 'message-ack', rule: 'receipt', schema: MessageIdSchema }, ({ messageId }) =>
    recordReceipt(ctx, 'delivered', messageId));

  onEvent(connection, { name: 'message-read', rule: 'receipt', schema: MessageIdSchema }, ({ messageId }) =>
    recordReceipt(ctx, 'read', messageId));
}

/** Opening and closing a conversation on screen, and typing in it. */
export function registerConversationHandlers(connection: Connection): void {
  const { socket, ctx } = connection;
  // Conversations this connection has open and takes part in. It saves a database read per
  // keystroke: joining already checked them.
  const typingIn = new Set<string>();

  onEvent(connection, { name: 'join-conversation', rule: 'joinConversation', schema: ConversationIdSchema },
    async ({ conversationId }) => {
      const conversation = await requireVisible(ctx, conversationId);
      const id = conversation._id.toString();
      if (!socket.connected) return null; // left while we were looking it up
      await ctx.channel.joinConversation(socket, id);
      if (findParticipant(conversation, ctx.me.userId)) typingIn.add(id);
      return { presence: presenceOfOthers(ctx, conversation) };
    });

  onEvent(connection, { name: 'leave-conversation', rule: 'joinConversation', schema: ConversationIdSchema },
    ({ conversationId }) => {
      typingIn.delete(conversationId);
      return ctx.channel.leaveConversation(socket, conversationId);
    });

  onEvent(connection, { name: 'typing', rule: 'typing', schema: TypingSchema }, ({ conversationId, isTyping }) => {
    if (!typingIn.has(conversationId)) throw new ChatError('FORBIDDEN', 'Join the conversation first');
    const { userId, role } = ctx.me;
    const others = { conversationIds: [conversationId], exceptSocketId: socket.id };
    ctx.channel.send(others, 'user-typing', { conversationId, userId, role, isTyping });
  });
}
