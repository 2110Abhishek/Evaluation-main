# Assignments

Each assignment is a feature the base app **does not have yet**. Pick one, claim it with an issue, and implement it end to end:
server, live events, UI, tests. Levels: **A** starter, **B** intermediate, **C** advanced, **D** expert.
**Hiring assignment (24 hours):** choose from **A** or **B**: they fit the time limit. **C** and **D** are bonus-level and very large; a small, finished, tested B beats a half-built D. See [HIRING.md](HIRING.md).

Every feature must work live for two users, survive a reload, and respect the rules in [CONTRIBUTING.md](../CONTRIBUTING.md).

## A. Starter

**A1. Load older messages.** The API already pages (`GET /messages/:chatId?before=`) but the app only shows the latest 50.
Load the previous page when the reader scrolls to the top, keep their scroll position, show a spinner, stop when `hasMore` is false.
*Done when:* a chat of 500 messages can be read from the first one, with no jump and no duplicates (`mergeMessages`).

**A2. Scroll-to-bottom button with new-message count.** When the reader has scrolled up and messages arrive, show a floating button with how many
are new; clicking it scrolls down.
*Done when:* the count resets at the bottom, and own messages never show it.

**A3. Emoji picker.** A button in the composer that inserts an emoji at the cursor (no heavy library; a small built-in set with categories is fine).
*Done when:* works with Enter-to-send, keyboard accessible, closes on outside click.

**A4. "Last seen".** The server already stores `lastSeenAt`. Show "last seen today at 14:05" under the name when the person is offline.
*Done when:* it updates live when they go offline, and uses the same date wording as the chat list.

**A5. Profile and avatar.** A screen to change your name, "about" and avatar picture (`PATCH /users/me`, upload with the same safety rules as attachments).
*Done when:* others see the new avatar in their list and header without a reload.

## B. Intermediate

**B1. Reply to a message.** Swipe or menu → "Reply"; the reply shows a quoted preview of the original and tapping it scrolls to it.
Needs a `replyTo` field on `Message`, the DTO, the socket payload and a validation that the original belongs to the same chat.
*Done when:* works for text and attachments, and a deleted original shows "Message deleted" (see B3).

**B2. Message reactions.** Long-press or hover → pick an emoji; reactions show under the bubble with counts; one reaction per person per message, changeable and removable.
New live event to the other person.
*Done when:* two users see the same reactions in real time and after reload.

**B3. Delete a message.** "Delete for me" and "Delete for everyone" (sender only, within a time limit you choose and document). Everyone sees "This message was deleted".
*Done when:* the chat list preview updates, attachments are removed from disk, and a stranger cannot delete.

**B4. Edit a message.** The sender can edit text within 15 minutes; the bubble shows "edited".
*Done when:* the other person sees the change live; the chat list preview updates if it was the last message.

**B5. Search inside a chat.** Search box in the header; matches are highlighted and you can step through them.
Server side: a text search endpoint with pagination and an index.
*Done when:* results from messages that are not loaded yet are found and jumped to.

**B6. Image preview before sending, with caption.** Photos picked from the menu are sent at once, with no caption. Show them large first, let the user add a caption
(the server already accepts `content` with attachments) and remove or add more images before sending.
*Done when:* the caption shows under the image in the bubble and in the chat-list preview.

## C. Advanced

**C1. Voice-note waveform and hold-to-record.** Voice notes already record, preview and play. Add a waveform to the audio bubble
(from the recorded data or `AnalyserNode`), "hold the mic to record, slide to cancel" on touch screens, and remember the playback position.
*Done when:* works in Chrome and Safari, and a cancelled recording sends nothing.

**C2. Offline outbox.** Messages written while offline are kept (IndexedDB or localStorage), shown as "sending", and sent in order when the connection returns, surviving a page reload.
*Done when:* airplane-mode test passes, with no duplicates (hint: message ids are made by the client).

**C3. Browser notifications and unread title.** Notify when a message arrives while the tab is hidden; show `(3) Vedaz Chat` in the tab title; ask permission politely.
*Done when:* no notification for the chat you are looking at, and clicking one opens that chat.

**C4. Pin, mute and archive chats.** Per-user settings for a chat (not shared with the other person). Pinned chats stay on top, muted chats do not notify or count in the title, archived chats move to an "Archived" list.
*Done when:* settings persist per user and sync live between a user's devices.

**C5. Starred messages and forwarding.** Star messages and list them; forward a message to one or more other chats.
*Done when:* forwarded messages are marked "Forwarded" and each target chat checks the permissions.

## D. Expert

**D1. Group chats.** Chats with many people: create a group, name, add/remove members, admins, "X added Y" system messages, ticks that become read only when everyone has read it.
This changes the `Chat` model (`participants` is limited to two today), `otherParticipant`, the typing and status events.
*Done when:* all existing tests still pass and the group flow has its own tests.

**D2. Scale to several server instances.** Use the Socket.IO Redis adapter so rooms work across processes, keep presence correct (a user on two servers), and document how to run it with `docker compose`.
*Done when:* two server instances behind a proxy deliver messages between users connected to different ones.

**D3. End-to-end encryption.** Encrypt message text in the browser (Web Crypto, key exchange of your design) so the server stores only ciphertext. Write down your threat model and what you chose not to protect.
*Done when:* the database holds no readable text, and key loss is handled in the UI.

**D4. Rate limiting and abuse protection for sockets.** Per-user limits on `newMessage` and `typing`, a spam guard, clear error acks, and tests that prove it.
*Done when:* a script sending 1000 messages per second is slowed down without hurting normal users.

---

### Bring your own idea
Discuss it in an issue first. Anything that fits a chat app and comes with tests is welcome.
