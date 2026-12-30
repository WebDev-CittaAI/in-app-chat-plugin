import type { Role } from '../identity/roles';
import type { PresenceState } from './presence';
import type { WireConversation, WireMessage } from './wireFormat';

/** Every event the server sends to browsers. */
export type ServerEvents = {
  'conversation-created': (conversation: WireConversation) => void;
  'participant-joined': (event: { conversation: WireConversation; userId: string }) => void;
  'new-message': (message: WireMessage) => void;
  'message-delivered': (event: { conversationId: string; messageId: string; deliveredAt: string }) => void;
  'message-read': (event: { conversationId: string; messageId: string; readAt: string }) => void;
  'conversation-read': (event: { conversationId: string; readBy: string; readAt: string }) => void;
  'user-typing': (event: { conversationId: string; userId: string; role: Role; isTyping: boolean }) => void;
  'user-presence': (event: { userId: string } & PresenceState) => void;
  'auth-expired': (event: { message: string }) => void;
};
