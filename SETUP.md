# Add the chat to your project

This guide is for teams in our organization who want the chat in their own website. There are two parts:

| Part | Who does it | How often |
|---|---|---|
| [1. Run the chat server](#part-1-run-the-chat-server) | One team | Once. Several websites can share one server |
| [2. Add the chat to your website](#part-2-add-the-chat-to-your-website) | Every team | Once for each website |

If a chat server is already running, ask the team that runs it for its address, a **key id** and a
**secret**, and go straight to [part 2](#part-2-add-the-chat-to-your-website).

Your website needs its own sign-in, because the chat is only for people who are signed in.

## Part 1: Run the chat server

You need [Node.js](https://nodejs.org) 22.12 or newer, and a MongoDB made only for the chat.

### 1. Get the code

```bash
git clone https://github.com/WebDev-CittaAI/in-app-chat-plugin.git
cd in-app-chat-plugin
npm --prefix server ci
npm --prefix widget ci
npm --prefix widget run build
```

To see it working first, run `npm --prefix server run demo` and open <http://localhost:4100/demo>. The
demo needs no database and no settings. Stop it with `Ctrl+C` before you go on.

### 2. Fill in the settings

```bash
cd server
cp .env.example .env
openssl rand -hex 32
```

The last command prints a master key. Open `.env` and set:

| Setting | Value |
|---|---|
| `NODE_ENV` | `development` on your computer, `production` on a real server |
| `MONGODB_URL` | The address of the MongoDB for the chat |
| `SITE_KEYS_MASTER_KEY` | The master key you just made |

Keep a safe copy of the master key. Without it, every website needs a new key. Never commit `.env`.

### 3. Start it

On your computer:

```bash
npm run dev
```

On a real server:

```bash
npm run build
npm start
```

Open `/health` on the server's address, such as <http://localhost:4100/health>. It should show
`{"data":{"status":"ok"}}`.

On a real server you also need:

- An `https://` address in front of it that lets WebSocket connections through.
- Only **one** running copy of the server. Several copies do not work together yet.
- Backups of the database.

### 4. Add each website

Do this in the `server` folder, once for each website:

```bash
npm run sites -- create-site --site my-shop --name "My Shop" --origin https://shop.example.com
npm run sites -- create-key --site my-shop
```

`--origin` is the address in the browser's address bar, up to the first `/`. Use it several times for
several addresses. `www.` counts as a different one. It must start with `https://`. The only
exception is `http://localhost:...`, which works when `NODE_ENV` is `development`.

The second command shows the key id and the secret, **only once**. Give them to the website's team in a
safe way, such as a password manager, and not in a chat message or an email.

## Part 2: Add the chat to your website

The examples use `https://chat.example.com` for the chat server. Use the real address instead.

### 1. Save the key on your backend

Set these where your backend keeps its other secrets. They must never reach the browser or git: whoever
has the secret can sign in as any user of your website.

```
CHAT_KEY_ID=key_...
CHAT_SECRET=...
```

### 2. Let your backend say who is signed in

This example is for Node.js with Express, after `npm install jsonwebtoken`:

```js
const jwt = require('jsonwebtoken');

function chatToken(user, role) {
  return jwt.sign({ role, name: user.name }, process.env.CHAT_SECRET, {
    algorithm: 'HS256',
    keyid: process.env.CHAT_KEY_ID,
    subject: String(user.id),
    audience: 'in-app-chat',
    expiresIn: '10m', // 15 minutes at most
  });
}

// For customers
app.post('/chat-token', requireLogin, (req, res) => {
  res.json({ token: chatToken(req.user, 'member') });
});

// For your support staff only
app.post('/agent-chat-token', requireLogin, requireSupportStaff, (req, res) => {
  res.json({ token: chatToken(req.user, 'agent') });
});
```

Replace these with what your website already has:

| In the example | What it must do |
|---|---|
| `requireLogin` | Answer `401` when nobody is signed in |
| `requireSupportStaff` | Answer `403` when the user is not support staff |
| `req.user` | The signed-in user from your own login, never from the request body |

**Do not leave out `requireSupportStaff`.** An agent token can read every chat of your website.

User ids must be different for customers and staff. If both can have the id `5`, use `customer-5` and
`agent-5`.

Other languages work too, with any JWT library. [server/API.md](server/API.md#tokens) lists what the
token must contain.

### 3. Show the chat to your customers

Put this line on every page where the chat should appear, for example in your main layout or
`index.html`:

```html
<script src="https://chat.example.com/widget.js" data-token-url="/chat-token" async></script>
```

| Optional | Example | If left out |
|---|---|---|
| `data-title` | `My Shop` | "Chat with us" |
| `data-greeting` | `Hi! Ask us anything.` | "Hi! How can we help?" |
| `data-color` | `#043282` | Dark blue. The text color adjusts by itself |
| `data-position` | `left` | Right |

### 4. Show the inbox to your support staff

Put this line on a page for your support staff, where the inbox should appear:

```html
<script src="https://chat.example.com/inbox.js" data-token-url="/agent-chat-token"></script>
```

| Optional | Example | If left out |
|---|---|---|
| `data-target` | `#support-chats` | The inbox appears where the script tag is |
| `data-height` | `80vh` | 720 px, or less on small screens |
| `data-color` | `#043282` | Dark blue |

### 5. Try it

1. Sign in as a customer. Open the chat in the corner and write something.
2. In another browser, or a private window, sign in as support staff and open the inbox page.
3. Open the chat under "Waiting", click "Answer this customer" and reply.

### If your website changes pages without reloading

This is true for most React, Vue and Angular websites. When somebody **signs out**, remove the chat:

```js
window.InAppChat?.stop();
window.InAppChatInbox?.stop();
```

When somebody signs in without a new page loading, start it again:

```js
window.InAppChat?.start({ tokenUrl: '/chat-token' });
```

If your website signs in with a token in a header instead of a cookie, leave out `data-token-url` and
get the chat token yourself. The other options have the same names without `data-`:

```js
window.InAppChat.start({
  getToken: async () => {
    const response = await fetch('/chat-token', { method: 'POST', headers: { Authorization: myLoginToken } });
    return response.ok ? (await response.json()).token : null; // null: nobody is signed in
  },
});
```

The inbox works the same way with `InAppChatInbox.start({ getToken, target: '#support-chats' })`.
`InAppChat.open()` and `InAppChat.close()` open and close the customer chat, for example from a "Help"
link.

### If your website has a Content Security Policy

Allow the chat server in both of these:

```
script-src https://chat.example.com
connect-src 'self' https://chat.example.com wss://chat.example.com
```

## If something does not work

Look in the browser's console first. Most mistakes are explained there.

| What you see | Usual reason |
|---|---|
| No chat button | Nobody is signed in (then `/chat-token` answers `401`), or `/chat-token` does not answer `{ "token": "..." }` |
| "Please sign in again to see the chats" in the inbox | The user is not signed in, or is not support staff |
| "not allowed to use this chat" | The website's address is not in the list. Use `set-origins`, see below |
| "refuses the token" | Wrong key id or secret, the key was switched off, or a server clock is wrong |
| `widget.js` is not found | The widget was not built: `npm --prefix widget run build` |
| "No connection. Trying again…" | The chat server is not running, or something in front of it blocks WebSocket and long requests |

## Looking after it

In the `server` folder:

| To do this | Command |
|---|---|
| Change a website's addresses (replaces the whole list) | `npm run sites -- set-origins --site my-shop --origin https://...` |
| See a website's keys | `npm run sites -- list-keys --site my-shop` |
| Switch off one key | `npm run sites -- switch-off-key --site my-shop --key key_...` |
| Switch a whole website off, or on again | `npm run sites -- switch-off-site --site my-shop` or `switch-on-site` |

On a server without development tools, use `node dist/cli/sites.js` instead of `npm run sites --`.

**Replace a key:** make a second one with `create-key`, put it on the website's backend, wait 15
minutes, then switch the old one off. If a secret has leaked, switch the key off first. Open connections
close within about a minute.

**Get a new version:** run these in the project folder, then start the server again.

```bash
git pull
npm --prefix server ci
npm --prefix widget ci
npm --prefix widget run build
npm --prefix server run build
```
