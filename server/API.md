# Chat server API

Every request needs `Authorization: Bearer <token>`.

## Tokens

A website's own backend signs them (example in [STANDALONE.md](STANDALONE.md#a-backend-say-who-is-signed-in)). A token is
a JWT signed with HS256:

| Part | Value |
|---|---|
| Header `kid` | The key id |
| `sub` | The user's id, as text, at most 128 characters |
| `role` | `member`, `agent` or `admin` |
| `name` | Optional, at most 120 characters |
| `aud` | `in-app-chat` |
| `iat`, `exp` | Required, at most 15 minutes apart |

The site is the one that owns the key. Any site named inside the token is ignored.

## Website addresses

The browser's `Origin` header must be exactly one of the site's allowed addresses. Otherwise the answer
is `FORBIDDEN`. This covers HTTP, live connections (also direct WebSocket) and `refresh-token`.

| Case | What happens |
|---|---|
| CORS preflight (`OPTIONS`) | Always answered. It has no token, so the site is not known yet. The real request is checked |
| No `Origin` header, such as a backend | Allowed, but a valid token is still needed |
| `http://localhost` | Only in development |

## Answers


- Success: `{ "data": ..., "meta": ... }`
- Failure: `{ "error": { "code": "...", "message": "..." } }`

| Code | HTTP | Try again? |
|---|---|---|
| `INVALID` | 400 | No, fix the input |
| `UNAUTHORIZED` | 401 | After getting a new token |
| `FORBIDDEN` | 403 | No. Also used for a website address that is not allowed |
| `NOT_FOUND` | 404 | No. Also used for other sites' conversations |
| `CONFLICT` | 409 | No |
| `RATE_LIMITED` | 429 | Yes, after `Retry-After` (sockets: `retryAfterMs`) |
| `SERVER_ERROR` | 500 | Yes |

## Roles

| Role | Sees | Can write |
|---|---|---|
| `member` | Conversations they take part in | In those |
| `agent`, `admin` | Every conversation of their site | After joining the conversation |

`agent` and `admin` can do the same things for now.

## HTTP

| Request | What it does |
|---|---|
| `GET /v1/conversations?limit=&cursor=&filter=` | Inbox, newest activity first, with last message and unread count |
| `GET /v1/conversations/:id` | One conversation, as it looks in the inbox |
| `POST /v1/conversations` | Member starts one. Optional `subject` and `clientConversationId` |
| `POST /v1/conversations/:id/participants` | The signed-in agent or admin joins |
| `GET /v1/conversations/:id/messages?limit=&before=&after=` | Messages, oldest first |
| `PUT /v1/conversations/:id/read` | Marks everything so far as read |
| `GET /widget.js`, `GET /inbox.js` | The chat box and the agent inbox for websites, no token needed |
| `GET /health` | Health check, no token needed |
| `POST /dev/tokens` | Development only. Body: `site`, `userId`, `role`, `name` |

`before` and `after` take a message id. `limit` is 1 to 100, 50 if left out.

`filter` is for staff: `waiting` (no agent has joined yet) or `mine` (the ones you joined). Without it you
get all of the site's conversations. Members always get only their own.

## Live connection (Socket.IO)

```js
const socket = io(serverUrl, { auth: (send) => send({ token: currentToken }) });

const reply = await socket.emitWithAck('send-message', {
  conversationId,
  body: 'Hello',
  clientMessageId: crypto.randomUUID(), // use the same one when you retry
});
if (reply.error) showError(reply.error.message);
else show(reply.data.message);
```

You send:

| Event | Payload | Reply data |
|---|---|---|
| `join-conversation` | `conversationId` | `presence` of the others |
| `leave-conversation` | `conversationId` | |
| `send-message` | `conversationId`, `body`, `clientMessageId` | `message`, `isDuplicate` |
| `message-ack` | `messageId` (it arrived) | |
| `message-read` | `messageId` (it was seen) | |
| `typing` | `conversationId`, `isTyping` | |
| `refresh-token` | `token` | `expiresAt` |

You receive: `new-message`, `message-delivered`, `message-read`, `conversation-read`, `user-typing`,
`user-presence`, `conversation-created`, `participant-joined`, `auth-expired`.

Agents and admins receive `new-message`, `conversation-created` and `participant-joined` for every
conversation of their site.

An agent who joins as a participant over HTTP must send `join-conversation` again before `typing`.

`auth-expired` comes just before the server closes a connection: the token ran out, or its key or site
was switched off. Send `refresh-token` with a new token before the old one ends to stay connected.

## After losing the connection

1. Get a new token if the old one has expired, and connect again.
2. Send `join-conversation` for each conversation on screen.
3. Load what you missed: `GET .../messages?after=<last message id>`, until `hasMore` is `false`.
4. Send unsent messages again with the same `clientMessageId`.

Connect before you load, so nothing falls in between. Step 3 returns only new messages, so load the
latest page as well if you want up-to-date ticks on older ones.
