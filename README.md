# In-App Chat Plugin

A support chat that any website in our organization can install in its own Node.js backend. It runs in their
server and keeps its data in their database:

```js
addChat({ app, server, mongoUrl: process.env.MONGODB_URL, getUser: (req) => req.user });
```

Inside the code a website is a **site**, and sites never see each other's data.

## What works now

The chat box for customers, the inbox for support agents, and the server behind them. Live messages, unread
counts and "Read" ticks work, and messages survive a lost connection.

**To use the chat in your project, let Claude add it.** Install the skill once:

```bash
claude plugin install in-app-chat --marketplace WebDev-CittaAI/in-app-chat-plugin
```

Then open your website's project in Claude Code and type `/in-app-chat:add-in-app-chat`. [SETUP.md](SETUP.md)
has the details, a prompt that works without the skill, and the steps for doing it by hand.

| Step | What | Status |
|---|---|---|
| 1 | Chat server with sites and conversations | Built |
| 2 | A key per site, token checks, allowed addresses per site | Built |
| 3 | Chat widget for websites | Built |
| 4 | Inbox for support agents | Built |
| 5 | Setup guide and demo site | Built |
| 6 | `addChat`: install it inside a website's own backend | Built |
| 6 | Claude skill that adds the chat to a website | Built |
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

For quick tests of the server you can use development tokens (`ENABLE_DEV_AUTH=true` in `.env`). They let
anyone sign in as anyone, so the server refuses to start with them unless `NODE_ENV` is `development` or
`test`.

## More

- [SETUP.md](SETUP.md): add the chat to a website
- [server/STANDALONE.md](server/STANDALONE.md): run it as a separate server, for backends that are not Node.js
- [server/API.md](server/API.md): requests and live events
- [CLAUDE.md](CLAUDE.md): how the code is organised, and its rules
