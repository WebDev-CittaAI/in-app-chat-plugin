# In-App Chat Plugin

A multi-tenant chat service. A "site" is one client website. **Keeping sites apart is the most
important property of this code.** Only `server/` exists so far (see the step table in README.md).

## Commands (in `server/`)

`npm run demo` · `npm test` · `npm run test:coverage` · `npm run typecheck` · `npm run build`

Tests and the demo start their own temporary MongoDB. Never point them at a real one.

## Where things are (`server/src`)

| Folder | Job |
|---|---|
| `identity/` | Turns a token into an `Identity`. New token schemes implement `IdentityVerifier` |
| `data/` | Models and repositories. Everything goes through `siteData(siteId)` |
| `live/` | Rooms and events (`SiteChannel`), presence, rate limits |
| `services/` | The rules. Every function takes a `SiteContext` |
| `http/`, `socket/` | Thin edges: check the input, call a service |

## Rules

1. The site and the user come only from the verified token, never from a body, query or payload.
2. Only `data/` may use the Mongoose models. A query without a `siteId` throws (`siteScopePlugin`).
   Every index starts with `siteId`.
3. Only `live/siteChannel.ts` builds room names or sends to rooms.
4. Anything kept in memory per person uses `personKey`, never the user id alone.
5. Listen to client events only through `onEvent`. It checks the payload and catches errors. Socket.IO
   does not catch what a handler throws, so one bad payload could stop the whole server.
6. Another site's conversation gets the same `NOT_FOUND` as one that does not exist.
7. A new feature needs a test in `test/e2e/siteSeparation.test.ts` that tries it from another site.

`test/data/siteScopePlugin.test.ts` checks rules 2 and 3.

## Good to know

- User ids must be unique within a site across all roles. If a site has a customer "5" and an agent
  "5", they count as one person.
- Presence and rate limits live in memory, so run one server only until they move to Redis.
- Switching a site off blocks new sign-ins. Open connections end when their token runs out.
- Socket.IO's connection state recovery is off on purpose (see `chatServer.ts`).
