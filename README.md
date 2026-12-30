# In-App Chat Plugin

One shared chat service that any website can add with a small script.
Each client website is a **site**, and sites never see each other's data.

## What works now

The chat server, real sign-in for each website, the chat box for customers, and the inbox for support
agents. Sites are added with a command, there is no page for it yet.

| Step | What | Status |
|---|---|---|
| 1 | Chat server with sites and conversations | Built |
| 2 | A key per site, token checks, allowed addresses per site | Built |
| 3 | Chat widget for websites | Built |
| 4 | Inbox for support agents | Built |
| 4 | Page to add sites | Not started |
| 5 | Setup guide and demo site | Not started |
| 6 | Deploy | Not started |
| 7 | Calls, file sharing, several servers | Later |

## Try it

You need [Node.js](https://nodejs.org) 22.12 or newer. You do not need a database or any other service.

1. Install (once):

   ```bash
   npm --prefix server install && npm --prefix widget install
   ```

2. Start the demo:

   ```bash
   npm --prefix server run demo
   ```

3. Open <http://localhost:4100/demo>.

| Person | Website | What to try |
|---|---|---|
| You are Asha, customer | Demo Shop | Open the chat in the corner and send a message |
| You are also Ravi, agent | Demo Shop | Open Asha's chat in the inbox, click "Answer this customer" and reply |
| An agent with Ravi's user id | Demo Clinic | Open the link "another website": that inbox stays empty |

The demo makes a real key for each website, and signs its users in with it. Press `Ctrl+C` to stop.
The demo uses a temporary database that is deleted when it stops.
If MongoDB is not installed on your computer, the first run downloads a copy, which takes longer.

## Run the tests

In the `server` folder, and the same in the `widget` folder:

| Command | What it does |
|---|---|
| `npm test` | Runs every test, with a temporary database |
| `npm run test:coverage` | The same, and shows how much of the code is tested |
| `npm run typecheck` | Checks the types |

The server tests also build the widget and the inbox, and try them in a real browser. They use Google Chrome if it is installed.
Otherwise run `npx playwright-core install chromium` once.

## Run the server with your own database

1. In the `server` folder, copy `.env.example` to `.env`.
2. Set `MONGODB_URL` to a MongoDB made only for this service.
3. Make a master key with `openssl rand -hex 32` and set it as `SITE_KEYS_MASTER_KEY`.
4. Build the widget and the inbox: `npm --prefix ../widget run build`.
5. Run `npm run dev`.

The master key encrypts every website's secret. Keep a safe copy: without it, every website needs a
new key. Never commit it, and use a different one for each environment.

For quick tests you can use development tokens instead (`ENABLE_DEV_AUTH=true`). They let anyone
sign in as anyone, so the server refuses to start with them unless `NODE_ENV` is `development` or
`test`.

## Connect a website

### 1. Add the site and make its key

In the `server` folder:

```bash
npm run sites -- create-site --site my-shop --name "My Shop" --origin https://shop.example.com
```

```bash
npm run sites -- create-key --site my-shop
```

The second command shows a **key id** and a **secret**. The secret is shown only once.

`--origin` is the address in the browser's address bar, up to the first `/`. Use it several times for
several addresses (`www.` counts as a different one). `http://localhost:...` works only when `NODE_ENV`
is `development` or `test`.

### 2. Sign a token on the website's backend

The website already knows who is logged in. Its backend signs a short token that says so (Node.js,
with `npm install jsonwebtoken`):

```js
const jwt = require('jsonwebtoken');

app.post('/chat-token', requireLogin, (req, res) => {
  const user = req.user; // from the website's own login, never from the request body
  const token = jwt.sign({ role: 'member', name: user.name }, process.env.CHAT_SECRET, {
    algorithm: 'HS256',
    keyid: process.env.CHAT_KEY_ID,
    subject: String(user.id),
    audience: 'in-app-chat',
    expiresIn: '10m', // 15 minutes at most
  });
  res.json({ token });
});
```

- Keep the secret on the backend. Anyone who has it can sign in as any user of that website.
- `role` is `member` for customers, and `agent` or `admin` for support staff.
- User ids must be unique across customers and staff. If a customer and an agent can both be "5", use
  ids such as `customer-5` and `agent-5`. Otherwise the chat treats them as one person.

### 3. Add the chat to the website's pages

One line, on every page where the chat should appear:

```html
<script src="https://chat.example.com/widget.js" data-token-url="/chat-token" async></script>
```

`src` is the address of the chat server. `data-token-url` is the address from step 2. The widget asks
it for a token with `POST`, and again before the old token ends. If it answers `401`, `403` or without
a token, nobody is signed in and the chat stays hidden.

| Optional | Example | If left out |
|---|---|---|
| `data-title` | `My Shop` | "Chat with us" |
| `data-greeting` | `Hi! Ask us anything.` | "Hi! How can we help?" |
| `data-color` | `#043282` | Dark blue. The text color adjusts by itself |
| `data-position` | `left` | Right |

When a customer signs out **without** a new page loading, remove the chat and everything in it:

```js
InAppChat.stop();
```

To get the token in another way, leave out `data-token-url` and start it yourself. The other options
have the same names (`title`, `greeting`, `color`, `position`):

```html
<script src="https://chat.example.com/widget.js" async
  onload="InAppChat.start({ getToken: () => myApp.fetchChatToken() })"></script>
```

`getToken` returns a new token, or `null` when nobody is signed in. `InAppChat.open()` and
`InAppChat.close()` open and close the chat, for example from a "Help" link.

If the website has a Content Security Policy, allow the chat server in `script-src` and
`connect-src` (`https://chat.example.com wss://chat.example.com`).

If the chat does not appear, look in the browser's console: a wrong address or token is explained there.

### 4. Give your support agents the inbox

Put this line where the inbox should appear, on a page only your support staff can open:

```html
<script src="https://chat.example.com/inbox.js" data-token-url="/agent-chat-token"></script>
```

`/agent-chat-token` is a second address on the website's backend. It is the same as in step 2, with two
differences: it checks that the user **is support staff**, and it signs `role: 'agent'`.

```js
app.post('/agent-chat-token', requireLogin, requireSupportStaff, (req, res) => {
  // the same as /chat-token, but with role: 'agent'
});
```

That check protects your customers' chats: whoever gets an agent token can read every chat of this
website. Hiding the page is not enough.

| Optional | Example | If left out |
|---|---|---|
| `data-target` | `#support-chats` | The inbox appears where the script tag is |
| `data-height` | `80vh` | 720 px, or less on small screens |
| `data-color` | `#043282` | Dark blue |

Agents see who is waiting, open a chat to read it, and click "Answer this customer" to reply. Only then
does the customer see "Read". As with the widget, call `InAppChatInbox.stop()` when an agent signs out
without a new page loading, and use `InAppChatInbox.start({ getToken })` to get the token in another way.

### 5. Replace a key

1. Make a second key with `create-key`. Both work.
2. Put the new key id and secret on the website's backend.
3. After 15 minutes, switch the old one off:

```bash
npm run sites -- switch-off-key --site my-shop --key key_...
```

If a secret has leaked, switch the key off first. New requests are refused at once, and open
connections close within about a minute.

`npm run sites` shows every command. On a server without development tools, use
`node dist/cli/sites.js` instead of `npm run sites --`.

## More

- [server/API.md](server/API.md): requests and live events
- [CLAUDE.md](CLAUDE.md): how the code is organised, and its rules
