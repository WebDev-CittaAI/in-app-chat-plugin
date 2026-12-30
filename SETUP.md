# Add the chat to your website

The chat is code that you install **inside your own backend**. It runs in your server, on your address, and
keeps everything in your own database. There is no other service, no account and no key.

| You write | Where |
|---|---|
| [1. Install the package](#1-install-the-package) | Your backend's folder |
| [2. Connect the database](#2-connect-the-database) | Your backend's environment variables |
| [3. Add the chat to your server](#3-add-the-chat-to-your-server) | The file that starts your server, such as `server.js` |
| [4. Show the chat to customers](#4-show-the-chat-to-customers) | Your page layout, such as `index.html` |
| [5. Show the inbox to support staff](#5-show-the-inbox-to-support-staff) | A page for your support staff |
| [6. Try it](#6-try-it) | Your website |

You need:

- A backend in **Node.js 22.12 or newer with Express** 4 or 5. For anything else, see
  [server/STANDALONE.md](server/STANDALONE.md).
- **MongoDB**.
- A website where people sign in. The chat is only for people who are signed in.
- Your backend running as **one process**: one replica, and no cluster mode. Several do not work together yet.

To see the chat first, follow "Try it" in the [README](README.md#try-it). It needs no database.

## 1. Install the package

Get the code and make one package file of it. This takes about a minute:

```bash
git clone https://github.com/WebDev-CittaAI/in-app-chat-plugin.git
cd in-app-chat-plugin
npm pack
```

This makes `in-app-chat-1.0.0.tgz`. Copy it into a folder `vendor` in your backend, and install it there:

```bash
npm install ./vendor/in-app-chat-1.0.0.tgz
```

Commit the `vendor` folder too. Then your host, such as Railway, can install it without access to this
private repository. If you use your own `Dockerfile`, copy `vendor` before `npm ci`.

## 2. Connect the database

Use the MongoDB address your website already uses, for example in your `.env` file or in the variables of
your backend on Railway:

```
MONGODB_URL=mongodb://127.0.0.1:27017/my_shop
```

If your website uses another database, such as PostgreSQL, add a MongoDB just for the chat. Your own
database stays as it is.

The chat uses the database named at the end of the address. If there is no name, MongoDB calls it `test`.
If you add a name to Railway's own address, also add `?authSource=admin`, or the password is refused:

```
MONGODB_URL=${{MongoDB.MONGO_URL}}/my_shop?authSource=admin
```

You do not create any tables. At the first start the chat makes these four collections, and it never
touches yours:

`in_app_chat_sites` · `in_app_chat_site_keys` · `in_app_chat_conversations` · `in_app_chat_messages`

Your users stay where they are. The chat stores only the id and the name that you give it in step 3.

## 3. Add the chat to your server

In the file that starts your server:

```js
const express = require('express');
const http = require('node:http');
const { addChat } = require('in-app-chat');

const app = express();
const server = http.createServer(app);

// ... your own login middleware, such as sessions or passport ...

addChat({
  app,
  server,
  mongoUrl: process.env.MONGODB_URL,
  getUser: (req) => {
    if (!req.user) return null; // nobody is signed in
    return {
      id: req.user.id,
      name: req.user.name,
      isSupport: req.user.role === 'support',
    };
  },
});

// ... your own routes, and your "page not found" handler last ...

server.listen(process.env.PORT || 3000);
```

Three things to check:

- `addChat` comes **after your login** and **before your "page not found" handler**.
- It is `server.listen(...)` at the end, not `app.listen(...)`.
- `getUser` uses **your own login**. Never take the user from the request's body or address.

| `getUser` returns | What it means |
|---|---|
| `null` | Nobody is signed in, so there is no chat |
| `id` | Your own id for this person. A string, a whole number or a MongoDB ObjectId |
| `name` | Shown in the chat. You can leave it out |
| `isSupport` | `true` only for your support staff. **They can read every chat of your website** |

`getUser` may be `async`, for example to look the user up in your database. If your login middleware is only
on some routes, put it in front of the chat: `app.use('/chat', yourLogin)`, before `addChat`. It must let
people through who are not signed in.

| Optional setting | Example | If left out |
|---|---|---|
| `path` | `'/support-chat'` | `/chat`. Change it also in steps 4 and 5 |
| `allowedOrigins` | `['https://www.example.com']` | Only pages on the same address as your backend |
| `website` | `'my-shop'` | Only needed when several websites share one database. Each needs its own name |

`addChat` returns an object with `close()`, for when you stop your server in an orderly way. Call it before
`server.close()`.

## 4. Show the chat to customers

Put this line in your page layout:

```html
<script src="/chat/widget.js" data-token-url="/chat/token" async></script>
```

| Optional | Example | If left out |
|---|---|---|
| `data-title` | `My Shop` | "Chat with us" |
| `data-greeting` | `Hi! Ask us anything.` | "Hi! How can we help?" |
| `data-color` | `#043282` | Dark blue. The text color adjusts by itself |
| `data-position` | `left` | Right |

## 5. Show the inbox to support staff

Put this line on a page for your support staff, where the inbox should appear:

```html
<script src="/chat/inbox.js" data-token-url="/chat/token"></script>
```

| Optional | Example | If left out |
|---|---|---|
| `data-target` | `#support-chats` | The inbox appears where the script tag is |
| `data-height` | `80vh` | 720 px, or less on small screens |
| `data-color` | `#043282` | Dark blue |

## 6. Try it

1. Start your server. It should show `[in-app-chat] ready`.
2. Sign in as a customer. Open the chat in the corner and write something.
3. In another browser, or a private window, sign in as support staff and open the inbox page.
4. Open the chat under "Waiting", click "Answer this customer" and reply.

## React, Vue and other websites that do not reload pages

A script tag inside a component does not run. Put both scripts in `index.html`, without `data-token-url`:

```html
<script src="/chat/widget.js"></script>
<script src="/chat/inbox.js"></script>
```

Start the chat when somebody is signed in, and stop it when they sign out. In React:

```jsx
// In the layout for signed-in customers
useEffect(() => {
  window.InAppChat?.start({ tokenUrl: '/chat/token' });
  return () => window.InAppChat?.stop();
}, [user.id]);

// In the page for support staff
useEffect(() => {
  window.InAppChatInbox?.start({ tokenUrl: '/chat/token', target: '#support-chats' });
  return () => window.InAppChatInbox?.stop();
}, [user.id]);

return <div id="support-chats" />;
```

The other options have the same names without `data-`, such as `title` and `color`. With a development
server such as Vite, send `/chat` on to your backend, with WebSocket: `'/chat': { target:
'http://localhost:3000', ws: true }` in `server.proxy`.

## If your pages and your backend have different addresses

For example pages on `https://www.example.com` and the backend on `https://api.example.com`:

1. Add `allowedOrigins: ['https://www.example.com']` to `addChat`.
2. Use the backend's whole address in the scripts and in the token address:

```html
<script src="https://api.example.com/chat/widget.js" data-token-url="https://api.example.com/chat/token" async></script>
```

If your login uses a header instead of a cookie, leave out `data-token-url` and get the token yourself:

```js
window.InAppChat.start({
  getToken: async () => {
    const response = await fetch('https://api.example.com/chat/token', {
      method: 'POST',
      headers: { Authorization: myLoginToken },
    });
    return response.ok ? (await response.json()).token : null; // null: nobody is signed in
  },
});
```

The inbox takes `getToken` too.

## If your website has a Content Security Policy

On the same address, `script-src 'self'` and `connect-src 'self'` are enough. For another address, add
`https://api.example.com` to both, and `wss://api.example.com` to `connect-src`.

## If something does not work

Look in the browser's console and in your server's output first.

| What you see | Usual reason |
|---|---|
| `addChat: ...` when the server starts | A setting is wrong. The message says which one |
| `[in-app-chat] no database, trying again soon` | The address or password in `MONGODB_URL` is wrong. Your website keeps working |
| `Authentication failed` | A database name was added to the address without `?authSource=admin` |
| No chat button | `getUser` returned `null`, so nobody is signed in |
| `/chat/widget.js` shows your own "page not found" | `addChat` comes after your "page not found" handler |
| "not allowed to use this chat" | The page has another address. Use `allowedOrigins` |
| "This is for customers" or "for staff" in the console | The widget is only for customers and the inbox only for `isSupport: true` |
| "No connection. Trying again…" | `app.listen()` was used instead of `server.listen()`, or a proxy blocks WebSocket |

## Get a new version

Run `git pull` and `npm pack` in this repository, copy the new file into `vendor`, and install it again as
in step 1.
