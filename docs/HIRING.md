# Hiring assignment: how it works

The best submission gets the job offer. Everyone gets the same rules, the same clock and the same scorecard.

## Timeline: 24 hours

| Step | What you do | Deadline |
| --- | --- | --- |
| 1. Claim | Open an issue with the **Take an assignment** template: assignment ID, your approach, your GitHub, resume link. | Reply from maintainers: usually within a few hours |
| 2. Start | The clock starts when a maintainer comments **"Assigned. Your 24 hours start now"** and adds the `claimed` label. The comment time is the official start. | Start = that comment |
| 3. Build | Fork, branch, build, test. | 24 hours from the start |
| 4. Submit | Open a pull request with the template, a screen recording (max 2 min) and a filled checklist. Then send the **PR title and link in the Internshala chat**. | **Start + 24 hours** |
| 5. Review | Maintainers score the PR. | Within 3 working days |
| 6. Interview | The top 3 to 5 scores get a 30-minute call. | After review |
| 7. Offer | The best overall result (score and interview) gets the offer. | After interviews |

- **Do not start before you are assigned.** Work done before the "Assigned" comment does not count, and a pull request from someone who was not assigned that assignment is closed without review.
- **Never push to `main`.** Work only on your own fork, on a `feature/...` branch, and open a pull request. Only maintainers merge, and `main` is protected.
- **Tell us on Internshala.** After you open the PR, send its exact title (for example `[B2] Message reactions`) and the link in your Internshala chat with us. A PR we cannot match to your Internshala application is not reviewed.
- Commits **after** the deadline are ignored. The last commit time on the PR branch is checked, and a PR opened late scores 0.
- No second chance after review. If the PR fails the automatic checks, you may fix **only the failing checks** within 1 hour of the notice.
- Pick an assignment that fits 24 hours. **A and B** assignments are meant for this. **C and D** are very large: you may try one, but a small, finished, well-tested B beats a half-built D.
- Up to 3 people may hold the same assignment. Candidates may not share code.

## Scoring: 100 points (+10 bonus)

| # | Area | Points | What a top score looks like |
| --- | --- | --- | --- |
| 1 | **Works end to end** | 30 | Meets every acceptance criterion; two users see it live; it survives a reload; the old features still work |
| 2 | **Code quality** | 20 | Follows the existing structure (models, controllers, services, hooks); real types; small functions; no dead code |
| 3 | **Tests** | 15 | Server tests for the happy path and the failures, in `server/tests/`; they pass |
| 4 | **Security and validation** | 15 | Participant check on every route and event; input limits; no trusting the client; safe file handling |
| 5 | **UI and UX** | 10 | Matches the existing look; works on a phone-size screen; loading, empty and error states |
| 6 | **Git and communication** | 10 | Clean commits, clear PR description, honest notes about what is not done, good recording |
| + | **Bonus** | up to 10 | Harder assignment finished (C or D), edge cases (offline, double click, two tabs), documented new events |

**Automatic zero on area 1** if: `npm test`, `npm run typecheck` or `npm run build` fails; the PR is late; or the feature only works in one browser tab.

**Deductions:** -5 for each broken existing feature, -10 for a security hole (for example a route without a participant check), -10 for committed secrets or `.env`, -5 for unrelated changes in the PR.

### Interview (30 minutes, decides between the top scores)
1. Walk through your PR for 5 minutes.
2. Live task: change something small in your own code (for example a limit, an event or a label) while you share your screen.
3. Questions about your choices: "why this event name", "what if two tabs", "how would this scale".

Final decision = PR score (70%) + interview (30%).

## Rules
- You must write the code yourself. Using an AI assistant is allowed only if you can explain every line in the interview; copied code you cannot explain fails the interview.
- Do not copy another candidate's PR. Similar PRs are both disqualified.
- Your submission is used for evaluation only and may be merged into the project under the MIT licence.
- Be respectful in issues and reviews.

## Commit guidelines

One small commit per logical step, in the form:

```
<type>(<scope>): <short summary in the imperative, max 72 characters>

<optional body: what and why, not how>
```

- **type:** `feat`, `fix`, `test`, `refactor`, `docs`, `chore`
- **scope:** `chat`, `socket`, `auth`, `ui`, `api`, `inbox`, `composer`, ...
- Examples:
  - `feat(socket): add reactionAdded event`
  - `feat(ui): show reactions under message bubble`
  - `test(api): reject reaction from non-participant`
  - `fix(inbox): keep unread count after reload`
- Do **not**: `update`, `changes`, `final`, `fix bug`; one giant commit; commits with `.env`, `node_modules`, uploads or build output.
- Rebase on `main` before you open the PR. Do not force-push after review has started.

## Branch and PR naming

- **Branch:** `feature/<ID>-<short-name>`, for example `feature/B2-message-reactions`
- **PR title:** `[<ID>] <Title>`, for example `[B2] Message reactions`. Post this same title in the Internshala chat.
- **Issue title:** `[Assignment <ID>] <title> - <github-username>`
- **Labels (maintainers set them):** `assignment`, `level:A`, `level:B`, `level:C`, `level:D`, `claimed`, `submitted`, `under-review`, `shortlisted`, `accepted`, `rejected`

## For maintainers: protect `main`

In GitHub: Settings → Branches → add a rule for `main`: require a pull request, require the `CI` check to pass, and block direct pushes (including force-pushes). Candidates work from forks and have no write access anyway. Add the `claimed` label only to the person who was assigned, and close any PR from someone else.

## Pull request guidelines

Before you open the PR, run and pass:
```bash
npm test
npm run typecheck
npm run build
```

Your PR description must contain (the template has these sections):
1. **Assignment** ID and title, `Closes #<issue>`, and your Internshala name.
2. **What I changed:** server, socket, client, in a few lines.
3. **How to test:** steps with two users, for example "log in as asha and ben in two windows...".
4. **Recording or screenshots:** the feature working live for two users, max 2 minutes.
5. **What is not done:** be honest; unfinished parts are fine if stated, hidden ones are penalised.
6. **Checklist** filled in.

Keep the PR **only about your assignment**. Small is good: aim for under 600 changed lines excluding tests.

## Reviewer scorecard (for maintainers)

Copy this into a comment on the PR and fill it in:

```
Candidate: @<username>        Assignment: <ID>        Submitted: <time> (deadline <time>)
Automatic checks pass: yes / no         On time: yes / no
1. Works end to end        __ / 30
2. Code quality            __ / 20
3. Tests                   __ / 15
4. Security & validation   __ / 15
5. UI & UX                 __ / 10
6. Git & communication     __ / 10
Bonus                      __ / 10
Deductions                 __
TOTAL                      __ / 100 (+10)
Notes:
```
