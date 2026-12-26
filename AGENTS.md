# 876 Projects agent instructions

This standalone repository, `876-workspace/876-projects` on GitHub, is the only source of truth
for **876 Projects**. Open every branch and pull request here. `raheemja/876-projects` is an old
copy: never push or open pull requests there.
Documentation lives in 876 Projects. Core identity and Billing are separate services
consumed through typed, bounded clients; local shared packages do not transfer ownership
of those services.

Projects owns `.` (Next.js), `apps/api` (Express),
`mcp`, `cli`, and the publishable SDK at `sdk/`.
Read package READMEs and `package.json` for commands; `pnpm dev` starts the app
and API, and `pnpm dev:mcp` starts MCP.

## Working with 876 Projects

876 Projects tracks the work on this repository, and the `eight76` CLI and the MCP
server are its agent interface.

- **Presence.** Establish your session before other work: hooks, a launcher or
  `projects_context` provide it, otherwise call `projects_session start` once.
- **To-do list, always.** Every orchestrator, worker and sub-agent writes a to-do list with
  its harness's own tool before any work of more than two steps, and keeps it current for
  the whole session: one item in progress, updated the moment an item starts, finishes or is
  blocked. Hooks sync it to 876. If a deferred tool has it, load that first; if the harness
  has none, send the list with `projects_session` (`update`, `tasks`). An orchestrator
  without a current list is not ready to launch anyone. Prefer the harness's own tools for
  reading, editing and searching files too.
- **Issues.** Create an Issue only for work this repository owns that has its own
  deliverable and acceptance criteria and needs a durable change. Host, quota, network
  and install failures, checks that fail for an unknown cause and agent mistakes go in
  the Execution Report. Full rule: Issue eligibility in the guidance
  `projects/work-management`.
- **Delegation.** Start workers through `eight76 run --brief <id>`, `eight76 delegate` or the
  `delegate.start` workflow, never by launching a harness directly. Workers edit and
  report; only the orchestrator commits, after reviewing the diff.
- **Plans.** A non-trivial delivery gets a plan folder on its feature branch with `plan.md`,
  `decisions/`, `briefs/`, `reports/` and, when delegated, `runbook.md`. Import it with
  `eight76 plans import <folder> --project <key> --issue <key> --goal <key|name>` before the
  first worker starts. Write the whole plan first: every phase's full Brief and every
  Decision, never only the first phases. Then update the files as reports arrive and
  re-import, so 876 Projects always holds the current plan. Never edit an earlier run's
  plan; write a new one and link it.
  Plan folders are working material and are not published in this repository.
- **Delivery lifecycle.** Statuses of Briefs, phases, Runs, Plans, linked Issues and Goals
  follow final Execution Reports and Run completion. An open Decision blocks only its own
  part. Full rule: [.agents/rules/projects/index.md](.agents/rules/projects/index.md).
- **Record writing.** Write and title every record (Issue, Goal, Plan, Brief, Report, Decision,
  pull request, handoff) by the engineering handbook: open
  [.agents/rules/projects/index.md](.agents/rules/projects/index.md) and read only the file
  for your task. Titles name the thing in plain sentence case, never an outcome claim and
  never a numbered prefix.
- **Docs.** Documentation lives in 876 Projects, not in a docs site or `docs/` folder here.
  Three things stay in Git: `.agents/adr/` (short Decisions that are hard to reverse,
  surprising without context and a real trade-off), `GLOSSARY.md` and `GLOSSARY-MAP.md`.
  Before changing code, call `projects_context` with your paths and read the pages it lists.
- **Finish.** After the PR merges, run `eight76 run finalize --run <id>`, then run
  `plan.reconcile` (`dryRun`) and confirm nothing remains before deleting the plan folder
  in the same PR.

## Working constraints

- Use **pnpm only** for package operations.
- Use your harness's native editing tools.
- Search for the existing owner before adding behavior, contracts, helpers, or dependencies.
- Complete authorized work and inspect actual verification results before reporting completion.
- Follow the testing row in [.agents/rules/code/index.md](.agents/rules/code/index.md): keep a test only when it would catch a
  realistic mistake nothing else catches. Verify every change; zero new tests is a normal result.
- Follow package-local `AGENTS.md` and README guidance.
- Editing does not authorize commits, pushes, deployment, or destructive production actions.
- Protected Git operations follow [.agents/skills/git-workflow/SKILL.md](.agents/skills/git-workflow/SKILL.md):
  never add AI attribution to commits or PRs, keep internal Projects keys out of PR titles
  and branch names, use Conventional Commits, and include `Summary` and `Verification`
  headings in PR descriptions. End the Summary with an `Issues:` line listing Projects keys
  or `Issues: none` followed by a reason.
- **Codex cloud does no design work.** Codex cloud ("codex dots") never files, claims or implements Issues labelled `design`, and never changes visual design: layout, spacing, typography, colour, icons, page anatomy, phone rows or shells. It may port functionality (saved views, filters, paging, record navigation, data loading) behind the existing look. When scanning PRs or code for Issues to file, it files only functional work; anything about how a screen looks is left for the owner, unfiled.

## Product and service boundaries

- Use the current domain model and
  vocabulary. Goals group
  Issues toward results; Cycles schedule work. Goal is its own entity.
- Agent sessions are Executions on Runs. Children default to the parent Run;
  a Brief in another Run places the child there. Lineage (`parentExecutionId`)
  is separate from Run membership RunTasks track semantic plan progress.
  Server activity determines session liveness; telemetry does not prove
  completion. See the agent guide,
  delivery lifecycle, and
  agent delegation.
  Retired Live views/native checklists must not return as a parallel model.
- Projects business rules, authorization, persistence, and provider integrations
  belong in `apps/api`; Next.js and MCP are adapters.
- Core owns identity, app assignments, shared access catalogs, flags, and
  entitlements. Billing owns money, rates, priced snapshots, and invoices.
  Reference external records by opaque IDs; no cross-service database joins or FKs.
- UI visibility is not authorization. Enforce permissions at the owning service.
  Keep app access, Team policy, feature rollout, and resource entitlements distinct;
  read the Teams contract for that work.
- `$876` is the Account root; Workspace, Platform, and product resources have explicit roots.
- Files follow canonical Storage ownership; read its index before changing uploads or keys.
- Keep secrets and privileged credentials out of source and browser bundles.
- Vercel is the deployment target for every Projects app; Cloudflare is for DNS
  and development Tunnels.
  Verify deployment wiring and live infrastructure against the deployment skill.

## Read only what matches the task

Do not preload the rule library. Start with the first clearly matching domain
index; load at most two indexes initially for cross-domain work. Read only
matching rows, and open further rules for concrete dependencies discovered
during implementation. Ordinary React edits do not require performance rules.

| Observable work                                                                                   | Start here                                                                                                               |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Express/API, SDK, data fetching, or Next.js API handler                                           | [.agents/rules/api/index.md](.agents/rules/api/index.md)                                                                 |
| Login, organization, permissions, app access, flags, or settings                                  | [.agents/rules/identity/index.md](.agents/rules/identity/index.md)                                                       |
| React/Next.js component, page, layout, UI copy, or theme                                          | [.agents/rules/frontend/index.md](.agents/rules/frontend/index.md)                                                       |
| Measured latency, rerenders, bundle size, or rendering bottleneck                                 | [.agents/rules/performance/index.md](.agents/rules/performance/index.md)                                                 |
| File upload, object reference, storage key, or file listing                                       | [.agents/rules/storage/index.md](.agents/rules/storage/index.md)                                                         |
| Code, types, naming, errors, tests, time integration, scripts, environment, or external contracts | [.agents/rules/code/index.md](.agents/rules/code/index.md)                                                               |
| Planning, importing, implementing, delegating, reconciling, closing, titling or writing records in 876 Projects | [.agents/rules/projects/index.md](.agents/rules/projects/index.md)                                                       |
| Write or title any record: issue, goal, plan, brief, report, decision, PR, handoff, update | [.agents/skills/engineering-handbook/SKILL.md](.agents/skills/engineering-handbook/SKILL.md) |
| Branch, commit, push, PR, review, conflicts, or merge                                             | [.agents/skills/git-workflow/SKILL.md](.agents/skills/git-workflow/SKILL.md)                                             |
| Deploy, release, production verification, or check status                                         | [.agents/skills/deployment/SKILL.md](.agents/skills/deployment/SKILL.md)                                                 |
| Community vs Cloud placement: shared, Community-only or Cloud-only features and their gates       | Edition feature map in the 876 Projects documentation (architecture/editions-feature-map) |
| Authorized AI delegation                                                                          | [.agents/skills/delegation/SKILL.md](.agents/skills/delegation/SKILL.md)                                                 |
| Thermo-nuclear maintainability review                                                             | [.agents/skills/thermo-nuclear-code-quality-review/SKILL.md](.agents/skills/thermo-nuclear-code-quality-review/SKILL.md) |

For Next.js routing, rendering, configuration, metadata, or proxy changes, read
the matching version-local guide in `node_modules/next/dist/docs/` first.
Preserve the generated Next.js block in `./AGENTS.md`.

## Instruction ownership

This is the cross-harness charter. Root `CLAUDE.md` imports only this file;
`GEMINI.md` points here. Detailed rules live only in `.agents/rules/`;
procedures live in `.agents/skills/`. Do not recreate a Claude rule mirror or
eagerly import detailed rules. Keep package facts local and shared conventions
in domain rules. Run `pnpm check:instructions` after routing or skill changes.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
