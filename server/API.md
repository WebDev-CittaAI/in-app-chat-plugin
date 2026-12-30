# Chat server API

Every request needs `Authorization: Bearer <token>`. The token says which site and person it is.

- Success: `{ "data": ..., "meta": ... }`
- Failure: `{ "error": { "code": "...", "message": "..." } }`

| Code | HTTP | Try again? |
|---|---|---|
| `INVALID` | 400 | No, fix the input |
| `UNAUTHORIZED` | 401 | After getting a new token |
| `FORBIDDEN` | 403 | No |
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
| `GET /v1/conversations?limit=&cursor=` | Inbox, newest activity first, with last message and unread count |
| `POST /v1/conversations` | Member starts one. Optional `subject` and `clientConversationId` |
| `POST /v1/conversations/:id/participants` | The signed-in agent or admin joins |
| `GET /v1/conversations/:id/messages?limit=&before=&after=` | Messages, oldest first |
| `PUT /v1/conversations/:id/read` | Marks everything so far as read |
| `GET /health` | Health check, no token needed |
| `POST /dev/tokens` | Development only. Body: `site`, `userId`, `role`, `name` |

`before` and `after` take a message id. `limit` is 1 to 100, 50 if left out.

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

An agent who joins as a participant over HTTP must send `join-conversation` again before `typing`.

## After losing the connection

1. Get a new token if the old one has expired, and connect again.
2. Send `join-conversation` for each conversation on screen.
3. Load what you missed: `GET .../messages?after=<last message id>`, until `hasMore` is `false`.
4. Send unsent messages again with the same `clientMessageId`.

Connect before you load, so nothing falls in between. Step 3 returns only new messages, so load the
latest page as well if you want up-to-date ticks on older ones.
