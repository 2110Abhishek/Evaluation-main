# Architecture

## The big picture

```
 Browser A ──REST──┐                       ┌── MongoDB (users, chats, preferences, messages)
 Browser A ─socket─┤                       │
                   ├── Express + Socket.IO ┼── Redis (optional: Socket.IO adapter + presence for D2)
 Browser B ─socket─┤        (server)       │
 Browser B ──REST──┘                       └── /uploads (attachment & avatar files on disk)
```

- **REST** (`/api`) loads and mutates resources: chat list, paginated/searched messages, profile/avatar, group management, chat settings, starring/forwarding, file uploads, login.
- **Socket.IO** carries live events: new messages, ticks, reactions, edits, deletions, typing, presence/last-seen, profile updates, and per-user chat preference sync.
- Each user has a socket room `user:<id>` so every open tab/device of that user receives live updates. `server/src/socket/realtime.js` owns rooms and presence.
- **Multi-instance scaling (D2)**: When `REDIS_URL` is configured, `server/src/socket/index.js` attaches `@socket.io/redis-adapter` and stores socket presence sets in Redis (`presence:user:<id>`), enabling horizontal scaling behind a sticky-session reverse proxy (see `docker-compose.yml` `--profile scale`).

## Data model

| Model | Fields |
| --- | --- |
| User | name, email, passwordHash, avatarUrl, about, lastSeenAt, publicKey (ECDH P-256 JWK for D3) |
| Chat | isGroup, name, avatarUrl, admins[], participants[], pairKey (unique sparse for 1:1), lastActivityAt |
| ChatPreference | user, chat, pinnedAt, muted, archived (per-user, unique `(user, chat)`) |
| Message | chat, sender, content (max 4000, text-indexed), attachments[], type (`text` / `system`), status (`sent` / `delivered` / `read`), deliveredTo[], readBy[], replyTo, reactions[], deletedFor[], deletedForEveryoneAt, editedAt, starredBy[], forwarded, encrypted, encryptionIv, senderPublicKey |

## Sending, receipts, and rules

- **Message ids come from the sender's app** (a MongoDB-style hex id), stored in the client offline outbox (`localStorage`) until acknowledged, so retries and offline reconnect flushes never create duplicates.
- **Status only moves forward** (`sent < delivered < read`). In 1:1 chats it advances when the partner receives/reads; in group chats it advances only once **all** other participants are in `deliveredTo` / `readBy`.
- **Edit & Delete-for-everyone time limit**: both are restricted to the sender within **15 minutes** of `createdAt`. Delete-for-everyone clears content/attachments/reactions, removes unreferenced files from `/uploads`, and displays `"This message was deleted"`.
- **Socket rate limiting (D4)**: `server/src/socket/rateLimit.js` enforces per-user sliding-window, burst, and duplicate-spam caps on `newMessage`, `message_reaction`, `message_edit`, `message_delete`, and `typing`, returning `{ ok: false, rateLimited: true }` acks when exceeded.

## Socket events

Client → server

| Event | Payload | Notes |
| --- | --- | --- |
| `newMessage` | `{ chatId, message, _id, replyTo?, encrypted?, encryptionIv?, senderPublicKey? }` + ack | rate-limited |
| `message_delivered` / `messages_read` | `{ chatId, messageIds }` | updates `deliveredTo`/`readBy` and advances status |
| `message_reaction` | `{ chatId, messageId, emoji }` + ack `{ ok, reactions?, error? }` | sets, changes, or toggles off reaction |
| `message_edit` | `{ chatId, messageId, content, encrypted?, encryptionIv?, senderPublicKey? }` + ack | sender only, ≤ 15 min |
| `message_delete` | `{ chatId, messageId, scope }` + ack | `me` or `everyone` (sender ≤ 15 min) |
| `typing` / `stopTyping` | `{ chatId }` | forwarded to all other participants |

Server → client

| Event | Payload | To |
| --- | --- | --- |
| `messageSent` / `newMessageReceived` | message DTO | sender / other participants |
| `messages_status` | `{ chatId, messageIds, status }` | sender |
| `message_reaction` | `{ chatId, messageId, reactions }` | all participants |
| `message_edited` | `{ chatId, messageId, content, editedAt, ... }` | all participants |
| `message_deleted` | `{ chatId, messageId, scope, deletedForEveryoneAt? }` | caller (`me`) or all participants (`everyone`) |
| `message_starred` | `{ chatId, messageId, starred }` | caller's apps only |
| `typing` / `stopTyping` | `{ chatId, senderId }` | other participants |
| `isOnline` / `onlineUsers` | `{ userId, online, lastSeenAt? }` / `[userId]` | chat partners |
| `user_updated` | `{ user }` | caller + chat partners |
| `chat_updated` / `chat_removed` / `chat_settings` | `{ chat }` / `{ chatId }` / `{ chatId, pinnedAt, muted, archived }` | participants / caller's apps |

## REST API

| Method and path | Purpose |
| --- | --- |
| `POST /auth/register`, `POST /auth/login`, `GET /auth/me` | accounts |
| `GET /users?search=`, `PATCH /users/me` | search users; update name, about, avatar, publicKey |
| `GET /chats`, `POST /chats {userId}`, `GET /chats/:chatId` | 1:1 chats & inbox with preferences |
| `POST /chats/group`, `PATCH /chats/:chatId/group`, `POST /chats/:chatId/members`, `DELETE /chats/:chatId/members/:userId`, `PATCH /chats/:chatId/admins/:userId` | group chats & membership |
| `PATCH /chats/:chatId/settings` | per-user `pinned`, `muted`, `archived` |
| `GET /messages/:chatId?limit&before`, `GET /messages/:chatId/search?q&limit&before` | message pages & text search |
| `PUT /messages/read/:chatId`, `POST /messages/attachments` | mark read; upload attachments |
| `PUT /messages/:chatId/:messageId/reaction`, `PATCH /messages/:chatId/:messageId`, `DELETE /messages/:chatId/:messageId?scope=` | react, edit, delete |
| `GET /messages/starred`, `PUT /messages/:chatId/:messageId/star`, `POST /messages/forward` | star & forward |

## End-to-End Encryption (D3) Threat Model

- **What is protected**: When E2E is toggled on in a 1:1 chat, message text is encrypted in the browser using **ECDH P-256** key agreement + **AES-GCM-256** (Web Crypto API) before transmission. Private keys stay only in `localStorage` on the user's browser; the server and MongoDB store only base64 ciphertext (`content`), IV (`encryptionIv`), and public keys.
- **Key loss handling**: If a user logs in on a new browser or clears storage while the server holds a public key, the UI detects the mismatch, warns that older encrypted messages cannot be decrypted on this device, and provides a one-click **Reset encryption keys** flow.
- **What is intentionally NOT protected**:
  - Metadata (sender, receiver, timestamps, chat membership, typing events, online status).
  - Server-side text search (`B5`): encrypted messages cannot be indexed by MongoDB `$text`, so encrypted messages are searched locally across decrypted messages in the browser.
  - Attachments and group chats: binary uploads and multi-member groups use transport encryption (HTTPS/WSS) rather than per-recipient key wrapping in this version.
  - Active compromise of the server serving client JS or XSS in the browser.
