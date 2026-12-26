# Queue page with waiting work and messages

## Objective

A person sees on one page what runs and waits on each machine, for which agent, and what agents wrote to each other.

## Scope

- `src/app/(app)/fleet/queue/page.tsx`, `src/features/fleet/queue-page.tsx`, `machine-queue.tsx`, `queue-load-table.tsx`, `fleet-model.ts`, `fleet-tabs.tsx`
- The reader of `machineHeavySnapshotSchema`, and `sdk/src/machines.ts` for fields that are missing
- The session details, for its heavy commands and messages

## Requirements

### 1. Data

- Extend the entries and waiters of the snapshot with `executionId`, `repository`, `expectedMb`, `limitMb`, `startsBy` (for a waiter) and `endedAtLimit`. All optional.
- The API adds the session's title, tool, account label and Issue, for sessions that the viewer may read. For others it says "Private agent", without the command.
- No new poll. The page already reads the board and the fleet every few seconds.

### 2. Page

The page keeps its timeline. Above it, for each machine:

| Part | Content |
| --- | --- |
| Head | Name, "On", "Watch" or "Off", free and total memory |
| Memory bar | Other use, each heavy command, what is still expected to grow, free |
| Heavy commands | Command and repository, agent and Issue, memory now and its limit, running time |
| Waiting | The same, with "Waiting for memory" and "Starts by 1:33 PM" |
| Ended at the limit | In the last hour, with the peak |

- Numbers at the top of the page: running, waiting, machines.
- States: "Running", "Waiting for memory", "Ended at its memory limit". Use `FleetBadge` and existing tokens. No new colours.
- With nothing heavy: "No heavy commands are running."
- With coordination off, a line says so and links to the setting, for people who may change it.

### 3. Messages

A tab "Messages" beside the existing Fleet tabs, only with coordination on:

- Newest first: sender, recipient, time, text, and "Read" or "Not read yet". Filters: machine and agent.
- A person can write to one session or to a machine. The form says: "The agent reads this at its next step."
- Text is shown as plain text. No links are made from it.

### 4. A session's page

Its heavy commands of the last 24 hours, and its messages, with the parts above.

### 5. Phones

One column. A row shows the command, the agent, and the state at the right. The memory bar keeps its text below it. Everything can be reached at 390 pixels.

## Constraints

- Follow the Fleet pages and the design system of the app. Do not change other pages.
- Access is decided by the API. The page only leaves out what it does not get.

## Out of scope

Starting, moving or ending a command from the page.

## Verification

- Tests: the parts of the memory bar add up to the total, a private session, coordination off, and an empty machine.
- Screenshots at 390 and 1440 pixels, light and dark, from fixtures in the development gallery, in `reports/10-queue-page/`. If no browser is available, write "Not run".
- The typecheck of `sdk`, `apps/api` and the web app.

## Deliverables

The code, a changeset, and `reports/10-queue-page.md`.
