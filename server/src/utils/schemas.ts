import { z } from 'zod';
import { DEFAULT_PAGE_SIZE, MAX_MESSAGE_LENGTH, MAX_PAGE_SIZE, MAX_SUBJECT_LENGTH } from '../config/limits';
import { OBJECT_ID_PATTERN } from './ids';

/**
 * The shape of everything a client can send, over HTTP or a socket. Unknown fields are dropped,
 * so a `siteId`, `senderId` or `role` in a payload never reaches the code.
 */
// Lowercase, as the server writes ids: room names and comparisons then always match.
const id = z.string().regex(OBJECT_ID_PATTERN, 'Not a valid id').toLowerCase();
/** A UUID, or anything else short and URL-safe. */
const clientId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, 'Must be 8 to 64 letters, digits, - or _');
const limit = z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE);
const MAX_TOKEN_LENGTH = 4096;
const MAX_CURSOR_LENGTH = 64;

export const ConversationIdSchema = z.object({ conversationId: id });
export const MessageIdSchema = z.object({ messageId: id });
export const TypingSchema = z.object({ conversationId: id, isTyping: z.boolean() });
export const RefreshTokenSchema = z.object({ token: z.string().min(1).max(MAX_TOKEN_LENGTH) });

export const SendMessageSchema = z.object({
  conversationId: id,
  body: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
  clientMessageId: clientId.optional(),
});

export const StartConversationSchema = z.object({
  subject: z.string().trim().min(1).max(MAX_SUBJECT_LENGTH).optional(),
  clientConversationId: clientId.optional(),
});

export const InboxQuerySchema = z.object({
  limit,
  cursor: z.string().max(MAX_CURSOR_LENGTH).optional(),
  filter: z.enum(['waiting', 'mine']).optional(),
});

export const HistoryQuerySchema = z
  .object({ limit, before: id.optional(), after: id.optional() })
  .refine((q) => !(q.before && q.after), 'Use either before or after, not both');
