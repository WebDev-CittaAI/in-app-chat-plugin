import { connectDatabase, disconnectDatabase } from '../data/database';
import type { SiteId } from '../data/siteId';
import { ensureSite } from '../data/siteRepository';
import { ChatError } from '../utils/chatError';

const RETRY_MS = 10_000;

export type SiteConnection = { currentSite(): SiteId; close(): Promise<void> };
type Options = { mongoUrl: string; website: string; retryMs?: number };

/**
 * Connects in the background and keeps trying. The chat is a guest in the website's backend: a
 * database problem may stop the chat for a while, but never the website.
 */
export function connectSite({ mongoUrl, website, retryMs = RETRY_MS }: Options): SiteConnection {
  let siteId: SiteId | null = null;
  let isClosed = false;
  let retryTimer: NodeJS.Timeout | undefined;

  async function connect(): Promise<void> {
    try {
      await connectDatabase(mongoUrl);
      siteId = (await ensureSite({ slug: website, name: website })).id;
      console.log('[in-app-chat] ready');
    } catch (err) {
      if (isClosed) return;
      console.error('[in-app-chat] no database, trying again soon:', (err as Error).message);
      await disconnectDatabase().catch(() => undefined);
      retryTimer = setTimeout(() => (attempt = connect()), retryMs);
      retryTimer.unref();
    }
  }
  let attempt = connect();

  return {
    currentSite() {
      if (!siteId) throw new ChatError('SERVER_ERROR', 'The chat is starting. Please try again');
      return siteId;
    },
    async close() {
      isClosed = true;
      clearTimeout(retryTimer);
      await attempt;
      await disconnectDatabase();
    },
  };
}
