# In-App Chat Plugin

A multi-tenant chat service. A "site" is one client website. Teams of the organization install
it in their own Express backend with `addChat` and give it their own database, see SETUP.md. It can also run as
a separate server for several sites (`Dockerfile`, server/STANDALONE.md). **Keeping sites apart is the most
important property of this code.** `server/` is the chat service, `widget/` the chat box customers see
on a website and the inbox for its support agents (see the step table in README.md).

## Commands (in `server/`)

`npm run demo` · `npm run sites` (sites and keys) · `npm test` · `npm run test:coverage` · `npm run typecheck` · `npm run build`

Tests and the demo start their own temporary MongoDB. Never point them at a real one.

## Where things are (`server/src`)

| Folder | Job |
|---|---|
| `identity/` | Turns a token into an `Identity`. New token schemes implement `IdentityVerifier` |
| `data/` | Models and repositories. Everything goes through `siteData(siteId)` |
| `live/` | Rooms and events (`SiteChannel`), presence, rate limits |
| `embed/` | `addChat`: the website's options, its users (`getUser`) and tokens for one process |
| `cli/` | The `npm run sites` tool |
| `services/` | The rules. Every function takes a `SiteContext` |
| `http/`, `socket/` | Thin edges: check the input, call a service |

## Rules

1. The site and the user come only from the verified token, never from a body, query or payload.
2. Only `data/` may use the Mongoose models. For conversations and messages, a query without a `siteId`
   throws (`siteScopePlugin`) and every index starts with `siteId`. Sites and keys are the exception:
   they are what tells us the site.
3. Only `live/siteChannel.ts` builds room names or sends to rooms.
4. Anything kept in memory per person uses `personKey`, never the user id alone.
5. Listen to client events only through `onEvent`. It checks the payload and catches errors. Socket.IO
   does not catch what a handler throws, so one bad payload could stop the whole server.
6. Another site's conversation gets the same `NOT_FOUND` as one that does not exist.
7. A new feature needs a test in `test/e2e/siteSeparation.test.ts` that tries it from another site.
8. The database also belongs to the website. Every collection name starts with `in_app_chat_`, and nothing
   else in there is touched (`test/data/database.test.ts`).
9. Every way in goes through `services/signIn.ts`, which checks the token and the website address.
10. The site is the one that owns the key that verified the token. Ignore any site named in a claim.
11. With `addChat` the chat is a guest in somebody's process. It uses its own Mongoose (`data/mongo.ts`), never
    stops the process or its HTTP server, and answers only under its own path.
12. Never log or store a secret or a token in the open. `create-key` shows a secret once.

`test/data/siteScopePlugin.test.ts` checks rules 2 and 3.

## The widget and the inbox (`widget/src`)

Commands in `widget/`: `npm run build` · `npm test` · `npm run test:coverage` · `npm run typecheck`

| Folder | Job |
|---|---|
| `chat/` | Tokens, connection, messages. Knows nothing about the screen. `ChatSession` is one customer's chat |
| `view/` | Everything on screen, in a shadow root. Partly shared with the inbox |
| `inbox/` | The agent inbox: `InboxSession` (the list and the threads) and its views |

1. They run on other people's websites. Never use `innerHTML` or inline `style="..."` attributes: text goes
   in through `el()`, styles through `styles.ts`. Websites with a strict CSP must work.
2. Everything on screen belongs to one person. If the token is for somebody else, start from empty
   (`TokenSource`). Tokens stay in memory only.
3. A message keeps its `clientMessageId` on every try, so it is never stored twice.
4. The server serves `widget/dist/widget.js` and `inbox.js`, which are not in git: build them when deploying.
5. `server/test/browser/` tries both in a real browser, on a separate strict website.
6. The widget takes only role `member`, the inbox only `agent` and `admin` (`TokenSource`).
7. An agent who only looks at a chat never marks it as read. They join first.
8. Live events can be faster than answers that are on their way. Nobody ever leaves a conversation, so
   `latestPeople` keeps the longer list.

## The Claude skill

`claude-plugin/skills/add-in-app-chat/SKILL.md` adds the chat to a website, and `.claude-plugin/marketplace.json`
makes it installable. It takes all technical steps from SETUP.md, so keep that file right and complete. When the
skill changes, raise `version` in `claude-plugin/.claude-plugin/plugin.json`, or nobody gets the update.

## Good to know

- User ids must be unique within a site across all roles. If a site has a customer "5" and an agent
  "5", they count as one person.
- Presence and rate limits live in memory, so run one server only until they move to Redis.
- Keys and sites are read from the database on every sign-in, because the command-line tool changes them
  from another process. Open connections are checked every 30 seconds (`socket/closeSwitchedOff.ts`).
  If the database is down they stay open, at most until their token ends.
- Changing a site's addresses affects new requests, connections and renewed tokens, not open connections.
- CORS allows every address on purpose; `signIn` does the real check (see `chatServer.ts`).
- The master key can't be replaced yet without making new site keys.
- Socket.IO's connection state recovery is off on purpose (see `chatServer.ts`).
