# Vedaz Chat: open-source assignment

A small **WhatsApp-style, real-time chat app** (React + Node + Socket.IO + MongoDB). It is the chat part of the
[Vedaz](https://vedaz.io) product, cleaned up so it stands on its own: no astrology, wallets, billing or AI, just
people chatting.

**The assignment:** the base app works, but it is deliberately missing the features every chat app has.
Pick one from [docs/ASSIGNMENTS.md](docs/ASSIGNMENTS.md), implement it end to end (server, socket, UI, tests) and open a pull request.

## What already works

- Sign up / log in (JWT), find people, one-to-one chats
- Real-time messages over Socket.IO, with **optimistic send**, **retry** of failed messages, and no duplicates
- **Ticks**: sending, sent, delivered, read (blue)
- Chat list with last message, time, **unread badges**, search, newest chat first
- **Typing…** indicator, **online** status
- Attachments (photo, video, document: pick, or paste an image) and **voice notes** (record, pause, preview, play with speed control)
- Clickable links, day separators, grouped bubbles, mobile layout (list or chat, with a back button)
- Server: ownership checks on every chat and message, rate-limited login, safe uploads, integration tests

## Run it

You need **Node 20+**.

```bash
npm install
npm run dev:memory     # no database to install: an in-memory MongoDB, already seeded with demo people
```

Open <http://localhost:5173>. You land on the **Signin / Signup** screen: create an account, or log in as `asha@example.com` and, in a private window, as `ben@example.com`
(password for every demo account: `password123`). Chat between the two.

Data from `dev:memory` is lost when you stop it. To keep your data, use a real MongoDB
(`docker compose up -d`, or your own), copy `server/.env.example` to `server/.env`, and run:

```bash
npm run seed           # optional demo data
npm run dev            # server on :5050, web app on :5173
```

| Command | What it does |
| --- | --- |
| `npm run dev:memory` | server + web app on an in-memory, seeded database |
| `npm run dev` | server + web app on the MongoDB from `server/.env` |
| `npm test` | server integration tests (they start their own in-memory MongoDB) |
| `npm run typecheck` | TypeScript check of the web app |
| `npm run build` | production build of the web app |

## How it is organised

```
server/src
  models/        User, Chat (exactly two people), Message
  controllers/   auth, users, chats, messages (REST)
  services/      messageService: saves a message and delivers it; moves ticks forward
  socket/        Socket.IO: login by token, one room per user, the events below
  middleware/    auth, uploads (safe types only), errors
client/src
  context/       AuthContext, SocketContext (+ useSocketEvent)
  hooks/         useChatInbox (the list), useConversation (one open chat)
  components/    ChatList, ConversationView, MessageBubble, Composer, ...
  utils/         message merging, link detection, date formatting
```

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before you start: it explains the data flow, the socket events and the
rules the code relies on (for example "a status never goes backwards").

## Hiring assignment

This repo is also a hiring assignment: you get **24 hours** per assignment and the best submission gets the offer.
Flow, scoring criteria, commit and PR rules: [docs/HIRING.md](docs/HIRING.md).

## Contributing

1. Pick an assignment from [docs/ASSIGNMENTS.md](docs/ASSIGNMENTS.md) and comment on its issue so nobody duplicates it.
2. Read [CONTRIBUTING.md](CONTRIBUTING.md) (branching, tests, pull-request checklist).
3. Open a pull request. Maintainers review against the acceptance criteria of the assignment.

## Credits and licence

The chat screens, components and look (purple theme, Gilroy font, bubbles with tails, composer, voice player) are taken from the Vedaz app;
only the astrology, wallet, billing and navigation parts were left out. MIT licence, see [LICENSE](LICENSE).
