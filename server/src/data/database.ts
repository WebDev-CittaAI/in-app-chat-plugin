import { ConversationModel } from './conversationModel';
import { MessageModel } from './messageModel';
import { mongo } from './mongo';
import { SiteKeyModel } from './siteKeyModel';
import { SiteModel } from './siteModel';

// Without these a dropped connection leaves no trace beyond whichever query was running.
mongo.connection.on('disconnected', () => console.warn('[db] MongoDB disconnected'));
mongo.connection.on('reconnected', () => console.log('[db] MongoDB reconnected'));
mongo.connection.on('error', (err) => console.error('[db] MongoDB error:', err));

export async function connectDatabase(url: string): Promise<void> {
  await mongo.connect(url);
  // Wait for the unique indexes: safe retries depend on them from the very first message.
  await Promise.all([SiteModel.init(), SiteKeyModel.init(), ConversationModel.init(), MessageModel.init()]);
}

export async function disconnectDatabase(): Promise<void> {
  await mongo.disconnect();
}
