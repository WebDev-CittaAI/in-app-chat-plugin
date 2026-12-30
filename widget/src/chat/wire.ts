/** What the chat server sends. See server/API.md. */
export type Message = {
  id: string;
  conversationId: string;
  senderId: string;
  senderRole: 'member' | 'agent' | 'admin';
  senderName: string | null;
  body: string;
  clientMessageId: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  createdAt: string;
};

export type Conversation = { id: string };
export type InboxItem = Conversation & { unreadCount: number };
export type Presence = { userId: string; online: boolean };

export type ServerEvents = {
  'new-message': (message: Message) => void;
  'message-delivered': (event: { messageId: string; deliveredAt: string }) => void;
  'message-read': (event: { messageId: string; readAt: string }) => void;
  'conversation-read': (event: { conversationId: string; readBy: string; readAt: string }) => void;
  'conversation-created': (conversation: Conversation) => void;
  'participant-joined': (event: { conversation: Conversation; userId: string }) => void;
  'user-typing': (event: { conversationId: string; userId: string; isTyping: boolean }) => void;
  'user-presence': (event: Presence) => void;
  'auth-expired': () => void;
};
