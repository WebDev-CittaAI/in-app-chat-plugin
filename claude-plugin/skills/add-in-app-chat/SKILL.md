---
name: add-in-app-chat
description: Adds our organization's in-app support chat to the website in the current project - a chat box for customers, a live inbox for support staff, and storage in the website's own MongoDB. Use when someone asks to add, build, install, set up, update or fix a chat, support chat, live chat, chat widget or customer support inbox in their website.
---

# Add the in-app chat to this website

The chat is finished and tested code from https://github.com/WebDev-CittaAI/in-app-chat-plugin. Your job is
to fit it into the website in the current project. **Never write a chat of your own, and never change or copy
parts of the chat's code.** If something in it does not fit, stop and tell the user.

The person may not be a developer. Use simple words, and say what you are doing at each step.

## Rules that always apply

- Change only what the chat needs. Do not tidy up, upgrade or reformat anything else.
- Never show, copy or log secrets. In `.env` files read only the variable **names**, for example with
  `cut -d= -f1 .env`.
- Never connect to a real or cloud database. Test only with a throwaway database on this computer. Many websites
  load `.env` by themselves, also in their tests. So before you start anything, set **every** variable name from
  `.env` to a test value in the shell, because those win over the file. If the project loads `.env` in another
  way, make sure of this first.
- Do not commit, push or deploy unless the user asks for it.
- Stop only programs that you started.

## Step 1: Check that the chat fits

Read the project first. Change nothing yet.

Look at every line of this table before you answer, and report all problems together. **Stop** means: change
nothing, explain in simple words what does not fit and what the choices are, and wait. That is also true when
nobody can answer.

| Needed | If it is missing |
|---|---|
| Node.js 22.12 or newer (`engines`, `Dockerfile`, `.nvmrc`) | If an older one is set, ask before you raise it. If none is set, tell the user to check it at their host |
| A backend with Express 4 or 5 that runs all the time | **Stop.** Explain that `server/STANDALONE.md` in the chat's repository describes the longer way, and ask if they want it: the chat then runs as a second program next to the website, with its own key. If they say yes, do step 2 and follow that guide instead of steps 4 and 5. This covers Python, PHP, Java, serverless hosting, and Next.js without a server of its own |
| A sign-in, so that the backend knows who the user is | **Stop.** The chat is only for people who are signed in |
| A way to know who is support staff | Ask, see step 3 |
| One running copy of the backend: no cluster mode, one replica | **Stop and explain:** with several copies, messages get lost. For the longer way this counts only for the chat server, not for the website |
| MongoDB | Any other database can stay. Tell them that they need a MongoDB just for the chat |

## Step 2: Get the chat

1. Clone the repository into a new temporary folder **outside** the project. If that fails, the user has no
   access: tell them to ask the owner of the repository for read access, and stop.
2. Run `npm pack` in it. It takes about a minute and makes `in-app-chat-<version>.tgz`.
3. Read `SETUP.md` in it **completely**. It is the instructions for every step below, and it is newer than
   anything you remember. Where this skill and `SETUP.md` differ, `SETUP.md` is right.

## Step 3: Make a plan and ask

Find these places in the project:

If pages and backend are in separate folders, the chat is installed in the **backend's** folder. Run the
project's own tests, type checks and builds now, and note the results to compare with later.

- the file that creates the Express app and starts it, and whether it uses `app.listen()`
- the login middleware: what it puts on the request, and whether it runs for every route or only some
- the "page not found" and error handlers
- the page layout for customers, and where the page for support staff is or should go
- whether pages and backend have the same address, also during development (Vite proxy, CORS)
- a Content Security Policy, for example from `helmet`
- how the host installs packages, for example a `Dockerfile`

Then show the user a short plan: each file you will change, and what you will add to it. Ask only what the
code cannot tell you. **Always confirm these two**, and wait for the answer:

1. **Who is support staff?** Say which field and value you found, for example `role === 'support'`. Those people
   can read every chat of the website. Never guess this. If there are other staff, such as doctors or admins, say
   that they will see neither the chat box nor the inbox.
2. **Where does the inbox go?** On an existing staff page, or on a new one.

If nobody can answer because you run without a person, still write the plan down and go on. For support staff
take the narrowest choice that the code or its documentation clearly supports. If a field already protects the
staff page, use that one, and never invent values for a field. Put the inbox on the existing staff page. Say both
at the top of your report. If the code has no sign of staff at all, use
`isSupport: false` for everyone and say that the inbox can't be used yet.

## Step 4: Add it

Follow steps 1 to 5 of `SETUP.md`, in that order. From step 1 only copying the package into `vendor` and
installing it is left. For React, Vue and similar websites use its section about them. Take special care of these:

- `getUser` reads the user from the website's **own, checked** login. Never from the body, the query, an
  unchecked header, or a token that was only decoded and not verified.
- `isSupport` is a real `true` or `false`. If the role is not on the request, look it up in the database.
- Login middleware that **refuses** visitors must not stand in front of `/chat`: the script files must load
  for everybody. `getUser` returning `null` is what keeps visitors out.
- The page with the inbox needs the website's own staff check too. In a single-page app, show the inbox only to
  support staff, the chat box only to customers, and neither to other staff.
- Look at the diff of `package.json` after installing. If npm changed its layout, restore the file and add only
  the new line, then check it with `npm ci`.
- `addChat` comes after the login and before the "page not found" handler, and the server is started with
  `server.listen()`.
- If the website already has a variable with its MongoDB address, use it. Otherwise add `MONGODB_URL`. Use the
  project's own way of reading settings, and add new names to `.env.example` if there is one.
- Follow the project's style: `import` or `require`, TypeScript or not, and its file structure.

## Step 5: Prove that it works

Start a throwaway MongoDB (an installed `mongod` on its own port and a temporary folder, or the
`mongodb-memory-server` package in a temporary folder). Start the website with test values only. Create a
customer, a support person and, if there are others, another member of staff there, with a script in the
temporary folder. Then check every line:

| Check | Expected |
|---|---|
| The server's output | `[in-app-chat] ready` |
| `GET /chat/widget.js` and `GET /chat/inbox.js`, not signed in | `200` |
| `POST /chat/token`, not signed in | `401` |
| `POST /chat/token` as a customer | `200`. The middle part of the token, decoded, has role `member` |
| The same as support staff | Role `agent` |
| The same as other staff who are not support | Role `member`, never `agent` |
| `POST /chat/token` as a customer, with `curl` and `Origin: https://evil.example` | `403` |
| Only if the pages have another address: the same with that address as `Origin` | `200` |
| The staff page as a customer | The website's own refusal. In a single-page app: no inbox |
| Only in a single-page app: sign out, then sign in as somebody else in the same tab | The chat disappears, then only the new person's chat is there |
| A page that does not exist | The website's own "page not found" |
| The project's own tests, type check and build | The same result as before your change |

If you can control a browser, also do step 6 of `SETUP.md`: write as a customer, answer as support staff, and
see the answer arrive. If you can't, tell the user how to do it.

If a check fails, look at "If something does not work" in `SETUP.md`. Do not work around it by making a check
weaker. Afterwards stop what you started and delete your temporary folders.

## Step 6: Report

Tell the user, in simple words and in this order:

1. If you ran without a person: the choices that they must confirm.
2. Whether it works, and which checks passed. Say clearly what you did **not** check.
3. Who counts as support staff now, and where the inbox is.
4. The files you changed.
5. What they still have to do: keep one replica, commit the `vendor` folder and, if you added a new variable, set
   it at their host **before** they deploy. Without it the website does not start.

## If the chat is already installed

- **Update:** do step 2, compare the versions, follow "Get a new version" in `SETUP.md`, then step 5.
- **Something is broken:** start with "If something does not work" in `SETUP.md`, then step 5 to find the
  first check that fails.
