# Run the chat as a separate server

**Use this only when your backend is not Node.js with Express**, for example Python, PHP, Java or Next.js
without its own server. Otherwise follow [SETUP.md](../SETUP.md), which is much shorter.

Each website runs its **own copy** of the chat, next to the
website, and the chat keeps its data in the website's own database.

```
Your website  ──── shows the chat and says who is signed in
     │
Chat server   ──── this repository, one more service in your Railway project
     │
Your database ──── the chat adds four collections of its own
```

| Step | Where you do it |
|---|---|
| [1. Try the demo](#1-try-the-demo) | Your computer |
| [2. Put the chat server on Railway](#2-put-the-chat-server-on-railway) | Your website's Railway project |
| [3. Connect the database](#3-connect-the-database) | Variables of the chat service |
| [4. Get a key for your website](#4-get-a-key-for-your-website) | A terminal |
| [5. Add the code to your website](#5-add-the-code-to-your-website) | Your website's backend and pages |
| [6. Try it](#6-try-it) | Your website |

You need read access to this repository, and a website where people sign in. The chat is only for people
who are signed in. You do not have to change any code in this repository.

## 1. Try the demo

You need [Node.js](https://nodejs.org) 22.12 or newer. The demo needs no database and no settings.

```bash
git clone https://github.com/WebDev-CittaAI/in-app-chat-plugin.git
cd in-app-chat-plugin
npm --prefix server ci
npm --prefix widget ci
npm --prefix server run demo
```

Open <http://localhost:4100/demo>. Stop it with `Ctrl+C`.

## 2. Put the chat server on Railway

1. Open the Railway project of your website and add a new service from the GitHub repository
   `in-app-chat-plugin`. If it is not in the list, the Railway GitHub App needs access to it.
2. Railway finds the `Dockerfile` by itself. It builds the server, the chat box and the inbox. You do not
   need a build or start command. The first start fails until step 3 is done.
3. In the service's settings, under **Networking**, choose **Generate Domain**. This is the chat server's
   address, such as `https://my-chat.up.railway.app`. It has `https://`, and live messages work through it.
4. In the service's settings, add an HTTP **healthcheck** with the path `/health`.
5. Keep **one** replica. Several do not work together yet.

New commits on `main` go live by themselves in every project that uses this repository. To choose the
moment yourself, turn off automatic deploys in the service's settings.

## 3. Connect the database

In the chat service, open **Variables** and add these two:

| Variable | Value |
|---|---|
| `MONGODB_URL` | The address of your database, see below |
| `SITE_KEYS_MASTER_KEY` | A new random value. Make it with `openssl rand -hex 32` |

Keep a safe copy of the master key, because without it you need a new key for your website. Then **seal**
both variables from their menu, so nobody can read them in Railway. Railway sets `PORT` itself.

### Which address?

| Your website uses | What to do |
|---|---|
| MongoDB on Railway | `MONGODB_URL=${{MongoDB.MONGO_URL}}`, if the database service is called `MongoDB` |
| MongoDB somewhere else, such as Atlas | The same address your website uses |
| PostgreSQL, MySQL or something else | The chat needs MongoDB. Add a MongoDB service to your Railway project, and use the first line of this table. Your own database stays as it is |

The chat uses the database named at the end of the address. If there is no name, MongoDB calls it `test`.
To choose the name on Railway, add it with `?authSource=admin`. Without that the password is refused:

```
MONGODB_URL=${{MongoDB.MONGO_URL}}/my_shop?authSource=admin
```

### What the chat puts in your database

It makes these collections by itself the first time it starts, and never touches your own:

`in_app_chat_sites` · `in_app_chat_site_keys` · `in_app_chat_conversations` · `in_app_chat_messages`

Your users stay where they are. The chat stores only the user id and the name that you send it in step 5.
Don't change these collections from your own code. Include them in your backups.

When it works, `https://my-chat.up.railway.app/health` shows `{"data":{"status":"ok"}}`.

## 4. Get a key for your website

The key lets your website say who is signed in. Make it once, inside the running chat service. Install
the [Railway command-line tool](https://docs.railway.com/cli), then:

```bash
railway login
railway link
```

Choose your project and the **chat** service. Then use your website's real address:

```bash
railway ssh -- node /app/server/dist/cli/sites.js create-site --site my-shop --name MyShop --origin https://shop.example.com
railway ssh -- node /app/server/dist/cli/sites.js create-key --site my-shop
```

`--origin` is the address in the browser's address bar, up to the first `/`. It must start with
`https://`. Use it several times for several addresses. `www.` counts as a different one.

The last command shows a key id and a secret, **only once**. Save them as variables of your **website's
backend** service, not the chat service, and seal the secret:

```
CHAT_KEY_ID=key_...
CHAT_SECRET=...
```

They must never reach the browser or git: whoever has the secret can sign in as any user of your website.

## 5. Add the code to your website

| What | Where |
|---|---|
| A. Two small routes | Your backend, next to your login routes |
| B. One line for customers | The page layout, such as `index.html` |
| C. One line for support staff | A page only your support staff can open |

The examples use `https://chat.example.com`. Use your chat server's address from step 2.

### A. Backend: say who is signed in

For Node.js with Express, after `npm install jsonwebtoken`:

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

Other languages work too, with any JWT library. [API.md](API.md#tokens) lists what the
token must contain.

### B. Pages: the chat for customers

```html
<script src="https://chat.example.com/widget.js" data-token-url="/chat-token" async></script>
```

| Optional | Example | If left out |
|---|---|---|
| `data-title` | `My Shop` | "Chat with us" |
| `data-greeting` | `Hi! Ask us anything.` | "Hi! How can we help?" |
| `data-color` | `#043282` | Dark blue. The text color adjusts by itself |
| `data-position` | `left` | Right |

### C. Staff page: the inbox

Put this where the inbox should appear:

```html
<script src="https://chat.example.com/inbox.js" data-token-url="/agent-chat-token"></script>
```

| Optional | Example | If left out |
|---|---|---|
| `data-target` | `#support-chats` | The inbox appears where the script tag is |
| `data-height` | `80vh` | 720 px, or less on small screens |
| `data-color` | `#043282` | Dark blue |

### React, Vue and other websites that do not reload pages

A script tag inside a component does not run. Put both scripts in `index.html`, without `data-token-url`:

```html
<script src="https://chat.example.com/widget.js"></script>
<script src="https://chat.example.com/inbox.js"></script>
```

Start the chat when somebody is signed in, and stop it when they sign out. In React:

```jsx
// In the layout for signed-in customers
useEffect(() => {
  window.InAppChat?.start({ tokenUrl: '/chat-token' });
  return () => window.InAppChat?.stop();
}, [user.id]);

// In the page for support staff
useEffect(() => {
  window.InAppChatInbox?.start({ tokenUrl: '/agent-chat-token', target: '#support-chats' });
  return () => window.InAppChatInbox?.stop();
}, [user.id]);

return <div id="support-chats" />;
```

The other options have the same names without `data-`, such as `color` and `title`.

### If your backend has another address, or your login uses a header

This is common when the pages and the backend are two Railway services. Use `getToken` instead of
`tokenUrl`, and call your backend the way the rest of your website does:

```js
window.InAppChat.start({
  getToken: async () => {
    const response = await fetch('https://api.example.com/chat-token', { method: 'POST', headers: { Authorization: myLoginToken } });
    if (response.status === 401) return null; // nobody is signed in
    if (!response.ok) throw new Error('No chat token'); // the chat tries again
    return (await response.json()).token;
  },
});
```

The inbox takes `getToken` too.

### If your website has a Content Security Policy

Allow the chat server in both of these:

```
script-src https://chat.example.com
connect-src 'self' https://chat.example.com wss://chat.example.com
```

## 6. Try it

1. Sign in as a customer. Open the chat in the corner and write something.
2. In another browser, or a private window, sign in as support staff and open the inbox page.
3. Open the chat under "Waiting", click "Answer this customer" and reply.

## If something does not work

Look in the browser's console first, then in the chat service's logs in Railway.

| What you see | Usual reason |
|---|---|
| The chat service stops: `MONGODB_URL is not set` or `SITE_KEYS_MASTER_KEY is not set` | A variable is missing, see step 3 |
| The chat service stops: `Authentication failed` | A database name was added without `?authSource=admin` |
| No chat button | Nobody is signed in (then `/chat-token` answers `401`), or it does not answer `{ "token": "..." }` |
| "Please sign in again to see the chats" in the inbox | The user is not signed in, or is not support staff |
| "not allowed to use this chat" | The website's address is not in the list. Use `set-origins`, see below |
| "refuses the token" | Wrong key id or secret, the key was switched off, or a server clock is wrong |
| "No connection. Trying again…" | The chat service is not running |

## Looking after it

Put `railway ssh -- node /app/server/dist/cli/sites.js` in front of each of these:

| To do this | Command |
|---|---|
| Change your website's addresses (replaces the whole list) | `set-origins --site my-shop --origin https://...` |
| See your keys | `list-keys --site my-shop` |
| Switch off one key | `switch-off-key --site my-shop --key key_...` |
| Switch the whole chat off, or on again | `switch-off-site --site my-shop` or `switch-on-site --site my-shop` |

**Replace a key:** make a second one with `create-key`, put it in your backend's variables, wait 15
minutes, then switch the old one off. If a secret has leaked, switch the key off first. Open connections
close within about a minute.

## Run it on your own computer with your website

Use a MongoDB on your computer for this, never the real one.

```bash
npm --prefix widget run build
cd server
cp .env.example .env
```

Set `SITE_KEYS_MASTER_KEY` and `MONGODB_URL` in `.env`, then:

```bash
npm run sites -- create-site --site my-shop --name MyShop --origin http://localhost:3000
npm run sites -- create-key --site my-shop
npm run dev
```

`--origin` is your website's local address. The chat server is at `http://localhost:4100`. Addresses with
`localhost` work only while `NODE_ENV` is `development`.
