# Contributing

> Taking part in the hiring assignment? Read [docs/HIRING.md](docs/HIRING.md) first: you have **24 hours** from the moment a maintainer assigns it to you,
> and your pull request is scored on the rubric there.

## Workflow

0. **Wait to be assigned.** Open an issue with the "Take an assignment" template and do not start until a maintainer comments "Assigned". Unassigned pull requests are closed.
1. Fork (never push to `main` of this repo), then branch from `main`: `feature/<assignment-id>-short-name` (for example `feature/B2-message-reactions`). PR title: `[B2] Message reactions`.
2. Make the change. Keep it to **one assignment per pull request**.
3. Before you push, all of these must pass:
   ```bash
   npm test
   npm run typecheck
   npm run build
   ```
4. Open a pull request using the template. Include a short screen recording or screenshots for anything visible.
5. Send the PR title and link in the Internshala chat.

## Commits

`<type>(<scope>): <summary>` with type `feat`, `fix`, `test`, `refactor`, `docs` or `chore`, for example `feat(socket): add reactionAdded event`.
Small, logical commits; no "update" or "final"; never commit `.env`, `node_modules`, uploads or build output. Details: [docs/HIRING.md](docs/HIRING.md#commit-guidelines).

## Rules for a good submission

- **Server and client together.** A feature is not done if it only works in one browser tab: check it with two users.
- **Never trust the client.** Every route and socket event must check that the caller is a participant of the chat
  (use `findChatFor` / `requireChatFor` in `server/src/utils/chatAccess.js`). The receiver comes from the chat, not from the request.
- **Add tests.** New server behaviour gets a test in `server/tests/` (copy the style of `chat-flow.test.js`).
- **Keep the live events consistent.** Reuse the existing event names and the DTO in `utils/messageDto.js`; document new events in `docs/ARCHITECTURE.md`.
- **No new heavy dependencies** without a reason in the pull request.
- Match the existing style: TypeScript with real types on the client, small functions, comments that say *why*.
- No secrets, no `.env`, no uploaded files in commits.

## Review checklist (what maintainers look at)

- [ ] The acceptance criteria of the assignment are all met
- [ ] Works live for two users at once, and after a page reload
- [ ] Works on a phone-sized screen
- [ ] Permission checks and input validation on the server
- [ ] Tests added and passing; typecheck and build pass
- [ ] No regressions: send, retry, ticks, unread badges, typing, attachments
