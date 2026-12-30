# In-App Chat Plugin

One shared chat service that any website can add with a small script.
Each client website is a **site**, and sites never see each other's data.

## What works now

Step 1 of the plan: the chat server. There is no widget to put on a website yet.

| Step | What | Status |
|---|---|---|
| 1 | Chat server with sites and conversations | Built |
| 2 | A key per site, token checks, allowed websites per site | Not started |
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

Press `Ctrl+C` to stop. The demo uses a temporary database that is deleted when it stops.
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
3. To get test tokens, set `ENABLE_DEV_AUTH=true` and fill in `DEV_AUTH_SECRET`.
4. Run `npm run dev`.

Test tokens let anyone sign in as anyone, so they work only on a developer's computer. The server
refuses to start with them unless `NODE_ENV` is `development` or `test`. Without them, nobody can
sign in until step 2 is built.

## More

- [server/API.md](server/API.md): requests and live events
- [CLAUDE.md](CLAUDE.md): how the code is organised, and its rules
