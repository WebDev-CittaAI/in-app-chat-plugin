/** What the chat server sends. See server/API.md. */
export type Role = 'member' | 'agent' | 'admin';
export type Message = {
  id: string;
  conversationId: string;
  senderId: string;
  senderRole: Role;
  senderName: string | null;
  body: string;
  clientMessageId: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  createdAt: string;
};

export type Participant = { userId: string; role: Role; name: string | null };
export type Conversation = { id: string; participants: Participant[]; lastActivityAt: string };
export type InboxItem = Conversation & { lastMessage: Message | null; unreadCount: number };
export type Filter = 'waiting' | 'mine' | 'all';
export type Presence = { userId: string; online: boolean };

export type ServerEvents = {
  'new-message': (message: Message) => void;
  'message-delivered': (event: { conversationId: string; messageId: string; deliveredAt: string }) => void;
  'message-read': (event: { conversationId: string; messageId: string; readAt: string }) => void;
  'conversation-read': (event: { conversationId: string; readBy: string; readAt: string }) => void;
  'conversation-created': (conversation: Conversation) => void;
  'participant-joined': (event: { conversation: Conversation; userId: string }) => void;
  'user-typing': (event: { conversationId: string; userId: string; isTyping: boolean }) => void;
  'user-presence': (event: Presence) => void;
  'auth-expired': () => void;
};
