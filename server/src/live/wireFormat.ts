import type { ConversationRecord } from '../data/conversationModel';
import type { MessageRecord } from '../data/messageModel';

/** What clients receive. Stored records never go out directly, so a new field can't leak. */
export function toWireMessage(message: MessageRecord) {
  return {
    id: message._id.toString(),
    conversationId: message.conversationId.toString(),
    senderId: message.senderId,
    senderRole: message.senderRole,
    senderName: message.senderName,
    body: message.body,
    // Lets the sender match this message to the copy still waiting on their screen.
    clientMessageId: message.clientMessageId ?? null,
    deliveredAt: message.deliveredAt?.toISOString() ?? null,
    readAt: message.readAt?.toISOString() ?? null,
    createdAt: message.createdAt.toISOString(),
  };
}
export type WireMessage = ReturnType<typeof toWireMessage>;

export function toWireConversation(conversation: ConversationRecord) {
  return {
    id: conversation._id.toString(),
    subject: conversation.subject,
    createdBy: conversation.createdBy,
    participants: conversation.participants.map(({ userId, role, name, joinedAt }) => ({
      userId,
      role,
      name,
      joinedAt: joinedAt.toISOString(),
    })),
    lastActivityAt: conversation.lastActivityAt.toISOString(),
    createdAt: conversation.createdAt.toISOString(),
  };
}
export type WireConversation = ReturnType<typeof toWireConversation>;
