# Faster chats, with history in Postgres

## Why
Opening a chat re-reads the agent's whole transcript on every open until a message is sent: about 2 s for a long chat, up to 18 s for the largest. About 98% of the 9 MB sent for that one is subagents' tool calls, hidden until a card is opened.

## Goals
- A chat opens quickly: newest messages first, older ones as you scroll up.
- History is stored in Postgres.

Not included: Redis, search, database backups, changes to how Claude or Codex run.

## Approaches
- **A: Postgres and Redis.** Redis would hold recent chats. With one user and one server process it adds a service and nothing else.
- **B: Postgres, recent chats in the server's memory.** Chosen.

## Step 1: load less (no database)
- The first load leaves out what ran inside subagents; each card says how many steps it has.
- Opening a card fetches them. A running card keeps updating live.
- Measure again before step 2.

## Step 2: Postgres
- A `postgres:17` service in Homebot's compose file, its own volume, listening on 127.0.0.1 only. Not shared with other projects' databases. Password in `.env` and `agents.env`.
- Only the agent service talks to it (new dependency: `pg`). The browser and web app do not.
- The transcript files remain the source of truth, since the agents need them to resume. Postgres is a copy.
- Tables: `chats` (key, agent, folder, title, dates, source version) and `items` (chat, position, id, parent, content).
- A chat is copied again only when its source changed (file size and time; Codex's updated time), and after each reply. Existing chats are copied in the background, one at a time (reading the largest takes about 900 MB of memory).
- First load: the newest 100 messages. Scrolling up fetches 100 more. Today anything beyond the last 400 cannot be seen at all.
- Memory keeps the newest page of the 20 most recently used chats.
- If Postgres is down, chats are read from the files as today.
- If an agent deletes an old transcript, the copy stays and is listed in History as read-only.

## Risks
- The database is a second copy of everything in chats, including any secret that appeared in one.
- A chat that changed outside Homebot is slow once, while it is copied again.
- Going live restarts the agent service, which cuts running chats; wait until all are idle.

## Done when
- Timings for the same two chats, before and after, are reported.
- Tests cover: details loaded on demand, paging, re-copy on change, and Postgres being down.
