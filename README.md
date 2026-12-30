# In-App Chat Plugin

One shared chat service that any website can add with a small script.
Each client website is a **site**, and sites never see each other's data.

## What works now

Steps 1 and 2 of the plan: the chat server, and real sign-in for each website. There is no widget
to put on a website yet.

| Step | What | Status |
|---|---|---|
| 1 | Chat server with sites and conversations | Built |
| 2 | A key per site, token checks, allowed addresses per site | Built |
| 3 | Chat widget for websites | Not started |
| 4 | Agent inbox, and a page to add sites | Not started |
| 5 | Setup guide and demo site | Not started |
| 6 | Deploy | Not started |
| 7 | Calls, file sharing, several servers | Later |

## Try it

You need [Node.js](https://nodejs.org) 22.12 or newer. You do not need a database or any other service.

1. Install (once):

   ```bash
   cd server && npm install
   ```

2. Start the demo:

   ```bash
   npm run demo
   ```

3. Open <http://localhost:4100/demo>.

The page shows three people side by side:

| Person | Website | What to try |
|---|---|---|
| Asha, customer | Demo Shop | Send a message. Ravi gets it at once and it changes to "Read" |
| Ravi, agent | Demo Shop | Reply. Start typing and Asha sees "Typing…" |
| Outsider, agent | Demo Clinic | Try to send. It is refused, although this person has Ravi's user id and Asha's conversation id |

The demo makes a real key for each website, and signs its users in with it. Press `Ctrl+C` to stop.
The demo uses a temporary database that is deleted when it stops.
If MongoDB is not installed on your computer, the first run downloads a copy, which takes longer.

## Run the tests

In the `server` folder:

| Command | What it does |
|---|---|
| `npm test` | Runs every test, with a temporary database |
| `npm run test:coverage` | The same, and shows how much of the code is tested |
| `npm run typecheck` | Checks the types |

## Run the server with your own database

1. In the `server` folder, copy `.env.example` to `.env`.
2. Set `MONGODB_URL` to a MongoDB made only for this service.
3. Make a master key with `openssl rand -hex 32` and set it as `SITE_KEYS_MASTER_KEY`.
4. Run `npm run dev`.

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

### 3. Replace a key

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
