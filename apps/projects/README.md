# 876 Projects

Client instrumentation suppresses React hydration diagnostics across every
Projects route, as requested. It filters only known hydration console messages
and recoverable browser error events; unrelated application failures remain
visible. Relative-time displays use the server snapshot, and recent report
timestamps avoid server/browser default-timezone differences.

Run `pnpm dev:projects` from the repository root to start the Projects app and
its Core, Projects, Work and Storage APIs. Work serves reminders and calendar
resources; Storage serves attachments.

`pnpm dev:env` configures Storage to verify Core service tokens through the
local Core API. Storage reads `.env.development.local` after its base env files.

After pulling Delivery schema changes, check migrations with
`pnpm --filter @876/projects-api exec prisma migrate status` and apply pending
migrations with `pnpm --filter @876/projects-api db:deploy` before using the new
readers. Development and production currently share the Projects database.

## Live identity and task cards

Live cards use Task counts as their only progress denominator: one rectangular
block per Task, with completed, active and remaining work shown separately.
Run Steps remain available in delivery details, without a second card counter.
Harness logos carry presence dots; model, reasoning and role are separate.
Only parent-linked executions are Subagents. A crashed/replaced root remains
execution history and does not become a subagent. Counts and dots require an
unexpired lease, and focus/navigation revalidate the latest snapshot.

Recent completion and idle/waiting work stay visible for five hours. Older
unfinished work is available under the collapsed attention history. Pending
checks and an open PR do not by themselves prove active execution or completion.

Home and `/delivery/live` share the same Live card when `projects-live-delivery`
is enabled through the existing server-side organization/user feature resolver.
Home shows at most three cards, with actionable states first and a See all link;
the server stats strip is independent of this display cap. Expanded multi-agent
cards use real execution parentage and existing execution detail routes.

The header uses the full Project name and shared `ProjectMark`; no missing
Milestone/Cycle placeholders are rendered. Summary is the explicit heading
resource summary only. AI display names use the shared registry (for example
`GPT 6.1 Sol`); raw model identifiers remain intact in diagnostics/storage.

Work clocks use execution/task/Step start times and meaningful work events.
Lease renewal only changes signal health. The shared one-second ticker pauses
while the document is hidden. Presence timestamps appear only when degraded.

Project appearance uses bundled icons or initials from its name. Manual choices
are separate from detected metadata and win until reset. Images, image uploads
and image discovery are excluded by the owner instruction for PROJ-619.

### Release order

1. Ship A1/A2 and apply `20261013060000_project_identity`; verify the seeded
   876 Projects manual identity and normalized Active Delivery Project identity.
   This is G1 and must precede enabling B3b's identity header.
2. Validate the shared cards on `/delivery/live`, then enable
   `projects-live-delivery` for the chosen organization/user and validate Home.
3. Confirm stable B4 rollout and supported PWA clients before the separate B5
   cleanup PR removes the legacy Home path and compatibility fields. Their
   presence in this change is intentional; do not remove them before that gate.

The production/shared database migration and flag enablement are release actions,
not consequences of local verification. No production migration or flag change
is made by the unit/browser checks.

### Focused verification

`pnpm --filter @876/projects-app exec vitest run --config verification/live.browser.config.ts`
checks collapsed/expanded geometry at 320/375/390/430px in light/dark themes,
overflow and 44px navigation targets. It produces no screenshots.
