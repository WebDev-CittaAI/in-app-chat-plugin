# In-App Chat Plugin

One shared chat service that any website in our organization can add with a small script.
Each client website is a **site**, and sites never see each other's data.

## What works now

The chat server, real sign-in for each website, the chat box for customers, and the inbox for support
agents. Websites are added with a command (`npm run sites`).

**To use the chat in your project, follow [SETUP.md](SETUP.md).**

| Step | What | Status |
|---|---|---|
| 1 | Chat server with sites and conversations | Built |
| 2 | A key per site, token checks, allowed addresses per site | Built |
| 3 | Chat widget for websites | Built |
| 4 | Inbox for support agents | Built |
| 5 | Setup guide and demo site | Built |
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

For quick tests of the server you can use development tokens (`ENABLE_DEV_AUTH=true` in `.env`). They let
anyone sign in as anyone, so the server refuses to start with them unless `NODE_ENV` is `development` or
`test`.

## More

- [SETUP.md](SETUP.md): run the server and add the chat to a website
- [server/API.md](server/API.md): requests and live events
- [CLAUDE.md](CLAUDE.md): how the code is organised, and its rules
