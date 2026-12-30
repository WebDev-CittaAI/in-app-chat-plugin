import { createChatApp } from './chatApp';
import { handOver } from './embed/handOver';
import { readOptions, type AddChatOptions } from './embed/options';
import { createOwnTokens } from './embed/ownTokens';
import { connectSite } from './embed/siteConnection';
import { tokenRoute } from './embed/tokenRoute';

export type { AddChatOptions } from './embed/options';
export type { WebsiteUser } from './embed/websiteUser';

export type Chat = {
  /** Ends every live chat connection and the chat's database connection. The website goes on. */
  close(): Promise<void>;
};

/** The database connection and who is online are kept once per process. */
let isAdded = false;

/**
 * Adds the chat to a website's own backend. Call it after the website's login middleware, so
 * `getUser` knows who is signed in, and before its "page not found" handler.
 */
export function addChat(options: AddChatOptions): Chat {
  const { app, server, mongoUrl, getUser, path, allowedOrigins, website } = readOptions(options);
  if (isAdded) throw new Error('addChat: the chat was already added. Call it once');
  isAdded = true;

  const site = connectSite({ mongoUrl, website });
  const tokens = createOwnTokens(site.currentSite);
  const chat = createChatApp({
    // The token names the one address it was given to, and that was checked then.
    signInRules: { verifier: tokens, allowLocalOrigins: true },
    cors: { origin: allowedOrigins, credentials: true },
    hasHsts: false, // the website decides that for its own address
    socketPath: `${path}/socket.io`,
    addRoutes: (routes) => void routes.post('/token', tokenRoute({ getUser, tokens, allowedOrigins })),
  });
  app.use(path, handOver(chat.app));
  chat.io.attach(server);

  return {
    async close() {
      chat.stop();
      chat.io.disconnectSockets(true);
      chat.io.engine.close(); // not io.close(): that would stop the website's server
      await site.close();
      isAdded = false;
    },
  };
}
