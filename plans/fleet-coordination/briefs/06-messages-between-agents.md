# Messages between agents

## Objective

The API stores a message from one agent session, a person or the daemon to one or more sessions, with access checks and limits.

## Scope

Read D07 first.

- `apps/api/prisma/schema/delivery.prisma` (`ExecutionNotice`, near line 1786) and a migration
- `sdk/src/notices.ts`, `sdk/src/resources/delivery.ts` near line 1647
- `apps/api/src/modules/delivery/delivery.message-service.ts`, new, with `delivery.notice-service.ts`, `delivery.repository.ts` (`createExecutionNotice`), `delivery.routes.ts` near line 877, `delivery.controller.ts`
- `apps/api/src/http/errors.ts`

## Requirements

### 1. Data

Add to `ExecutionNotice`:

```prisma
  /// Set for a message: the session, person or daemon that sent it.
  senderKind      String? @map("sender_kind")
  senderUserId    String? @map("sender_user_id")
  /// The text of a message. Other notices use `summary` only.
  body            String? @db.VarChar(1000)
  replyToId       String? @map("reply_to_id")
  acknowledgedAt  BigInt? @map("acknowledged_at")
  expiresAt       BigInt? @map("expires_at")
```

- `subjectExecutionId` is the sending session. `senderKind` is `agent`, `person` or `system`, with a check in the database.
- `replyToId` refers to a notice of the same tenant, set to null when that one is deleted.
- An index on `(tenantId, expiresAt)` for the removal of expired messages by the existing hourly job.
- Follow the schema checks of the repository (`pnpm check:database`).

New kinds: `agent.message` and `heavy.finished`.

### 2. Routes

| Route | Body or query | Answer |
| --- | --- | --- |
| `POST /delivery/messages` | `to`, `text`, `replyTo?`, `expiresInSeconds?` (60 to 604,800, 86,400 by default) | `{ sent: number, recipients: [{ executionId, title }] }` |
| `GET /delivery/messages` | `with?` (a session), `unread?`, `limit`, `startingAfter` | The caller's sent and received messages, newest first |
| `POST /delivery/messages/:id/acknowledge` | | The message |

```ts
export const messageTargetSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('session'), executionId: z.string().min(1) }),
  z.strictObject({ kind: z.literal('run'), runId: z.string().min(1) }),
  z.strictObject({ kind: z.literal('machine'), machineId: z.string().min(1) }),
  z.strictObject({ kind: z.literal('organization') }),
])
```

### 3. Rules

| Rule | Error |
| --- | --- |
| The sender is the caller's own session. A body cannot name another one | `projects/forbidden` |
| A recipient in a project that the caller cannot read is left out, and is not named. When none is left | `projects/message-recipient-not-found` |
| `organization` is for people with the permission to manage the fleet, and for the daemon | `projects/forbidden` |
| `machine` reaches root sessions only, not workers | |
| A session that has ended gets nothing. When it was the only recipient | `projects/message-recipient-ended` |
| More than 30 messages an hour from one sender | `projects/message-limit`, with the time of the next one |
| More than 10 unread messages from one sender to one recipient | `projects/message-limit` |
| The setting `fleet.coordination` is not `on` | `projects/coordination-off` |

- A delegated worker may write to its own parent, to the sessions of its Run, and may answer a message it received. Anything else is `projects/forbidden`. Extend `delivery.worker-authorization.ts`.
- One message to many recipients makes one row for each, in one transaction, with at most 50 recipients.
- Remove control characters and terminal codes from the text (`sanitizeActivityText` has the rules), and refuse an empty text.
- Text that looks like a secret is refused, with the check that other agent texts already pass.

### 4. SDK

`delivery.messages.send`, `.list` and `.acknowledge`, with schemas and types beside the notices.

## Constraints

- A message changes no permission, status, Brief or Issue.
- Existing notices behave as before. Their lists do not contain messages unless the caller asks for the kind.

## Out of scope

Showing messages to agents (Phase 7) and to people (Phase 10).

## Verification

- Database tests: access across two projects, a worker that writes to a foreign session, both limits, two sends at the same moment at the limit, expiry, and a reply.
- `pnpm check:database`, the route access tests, and the typecheck of `sdk` and `apps/api`.
- Without a database in the cloud, write the tests, run the others, and mark them "Not run".

## Deliverables

The code, a migration, a changeset, and `reports/06-messages-between-agents.md`.
