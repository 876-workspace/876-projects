# 876 Projects agent instructions

This standalone repository is the active source of truth for **876 Projects**.
Documentation lives in 876 Projects, including the reactivation and extraction history. Feature
work is authorized here. Core identity and Billing services remain owned by the
876 monorepo and are consumed through typed, bounded clients; local shared
packages do not transfer ownership of those services.

Projects owns `.` (Next.js), `apps/api` (Express),
`mcp`, `cli`, and the publishable SDK at `sdk/`.
Read package READMEs and `package.json` for commands; `pnpm dev` starts the app
and API, and `pnpm dev:mcp` starts MCP.

<!-- BEGIN:876-ecosystem (synced from 876-projects; edit there, then run eight76 guidance sync) -->

## 876 ecosystem rules

These rules are the same in every 876 repository, harness and machine.

**Presence first.** Before any other work: establish your 876 Projects session (hooks,
a launcher or `projects_context` give it; otherwise `projects_session start` once),
verify it runs on the right Run with your harness and model, repair it or tell the
user, then continue. Keep your plan in your harness's todo list; hooks sync it.

**Launch agents only through 876**: `eight76 run --brief <id>`, `eight76 delegate` or
the `delegate.start` workflow. Never start a harness directly. Workers edit and
report; only the orchestrator commits, after reviewing the diff. Inside T3 Code, T3's
agent tools are compatible. Before using another machine, run `eight76 doctor` there.

**Plans.** Every non-trivial delivery gets a new folder `plans/<slug>/` on its feature
branch: `plan.md`, `decisions/`, `briefs/`, `reports/`, `runbook.md` when delegated
(its status table is the checklist), `research/` when needed. Import it with
`eight76 plans import plans/<slug> --project <key> --issue <key> --goal <key|name>`
before the first worker starts. Never edit an earlier run's plan; write a new one
and link it. Brief size follows the model: one full Brief per phase for Claude and
Codex, small step-by-step child Briefs for Gemini.

**Delivery lifecycle.** Statuses of Briefs, phases, Runs, Plans, Run-linked Issues and
Goals flow on their own from final Execution Reports and Run completion. Starting
implementation accepts agreed Decisions; an open Decision (`kind: "open-question"` or
`OPEN:` title) blocks only its own part — propose a recommended default and keep going
elsewhere. Full shared rule: [.agents/rules/projects/index.md](.agents/rules/projects/index.md).

**Record writing.** Write and title every record (Issue, Goal, Plan, Brief, Report, Decision,
pull request, handoff) by the 876 engineering handbook: open
[.agents/rules/projects/index.md](.agents/rules/projects/index.md) and read only the file
for your task. Titles name the thing, never an outcome claim.

**Docs live only in 876 Projects.** Never create a docs site, a `docs/` folder or
docs files in a repository, with three exceptions owned in Git and synced one-way
through `eight76 knowledge sync`: `.agents/adr/` (short Decisions that pass the three
tests: hard to reverse, surprising without context, real trade-off), `GLOSSARY.md`
(root or package-level domain vocabulary), and `GLOSSARY-MAP.md` (monorepo glossary
index). Before changing code, call `projects_context` with your paths and read the
pages it lists. The last phase of every plan is documentation: a Gemini writer reads
the merged code first, writes Stripe-style pages and publishes them with the
`docs.write` workflow to the owning project.

**Finish.** When the PR is merged, run `eight76 run finalize --run <id>`: it imports
the plan a final time, records decisions and links, runs the docs check, stops the
run's workers, removes its clean worktrees and temp files, and writes a cleanup
receipt. Run `plan.reconcile` (`dryRun`) and verify nothing remains before deleting
`plans/<slug>/` in the same PR. Run `fleet-reap` before launching workers and after
they finish.

<!-- END:876-ecosystem -->

## Working constraints

- Use **pnpm only** for package operations.
- Use native harness editing tools; Codex uses `apply_patch`.
- Search for the existing owner before adding behavior, contracts, helpers, or dependencies.
- Complete authorized work and inspect actual verification results before reporting completion.
- Follow package-local `AGENTS.md` and README guidance.
- Editing does not authorize commits, pushes, deployment, or destructive production actions.

## Product and service boundaries

- Use the current domain model and
  vocabulary. Goals group
  Issues toward results; Cycles schedule work. Goal is its own entity.
- Agent sessions are Executions on Runs. Children default to the parent Run;
  a Brief in another Run places the child there. Lineage (`parentExecutionId`)
  is separate from Run membership (D09). RunTasks track semantic plan progress.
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
  Deployment wiring and live infrastructure require verification against
  the reactivation record in 876 Projects and the deployment skill.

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
| Community vs Cloud placement: shared, Community-only or Cloud-only features and their gates       | Edition feature map in 876 Projects (architecture/editions-feature-map) |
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
