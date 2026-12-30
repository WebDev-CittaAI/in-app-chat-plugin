import { ConversationRepository } from './conversationRepository';
import { MessageRepository } from './messageRepository';
import type { SiteId } from './siteId';

/**
 * The only way the rest of the server reaches conversations and messages. You must say which site
 * you mean before you can ask for anything, so there is no call that could forget it.
 *
 *   const { messages } = siteData(identity.siteId);
 *   await messages.findById(id); // null for another site's message
 */
export type SiteData = { conversations: ConversationRepository; messages: MessageRepository };

export function siteData(siteId: SiteId): SiteData {
  return { conversations: new ConversationRepository(siteId), messages: new MessageRepository(siteId) };
}
