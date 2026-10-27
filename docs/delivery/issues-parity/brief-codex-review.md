# Brief — Review and refine the Issues parity plan (PROJ-33)

876 tracking — your session: agex_cff946c085184fc2bf58ac9ac53a06c5 (parent agex_58bdf66b9e47478f9ad2132a891c3fa4).
Update with session_update. Save written report via execution_report_submit(execution="agex_cff946c085184fc2bf58ac9ac53a06c5", bodyMarkdown, status="final", result), then session_end(session="agex_cff946c085184fc2bf58ac9ac53a06c5", outcome, summary, changedPaths). No new Issue; no session_start. Docs only if assigned (they are — see Deliverables).
Without Projects access, put the report in the local report file and end with:
876: OUTCOME=<completed|failed> CHANGED=<comma-separated paths> SUMMARY=<one line>

## Task

You are reviewing a product/engineering plan, **not implementing it**. Read
`docs/delivery/issues-parity/plan-original.md` (the plan supplied by the user).
It was written against `main@9338afd`; the repository is now at `main@96f01d0b`
(branch `docs/issues-parity-plan`). It was written with monorepo-style paths
(`apps/projects-api`, `apps/projects-mcp`, `apps/projects`) that do not exist here.

Audit the plan against the actual code and produce a refined plan that an
implementer can execute without rediscovering the codebase.

Repository layout (from `AGENTS.md`): Next.js app at `.` (`src/app`, `src/…`),
Express service at `src/server` (business rules — e.g. `src/server/modules/issues`,
`comments`, `collaboration`, `development-links`, `automation`, `workflows`,
`labels`, `teams`, `templates`, `record-attachments`, `delivery`, `run-tasks`,
`webhooks`), MCP at `mcp/src`, CLI at `cli/`, publishable SDK at `sdk/`, shared
packages at `packages/projects` and `packages/projects-ui`, Prisma schema under
`prisma/`. Use `docs/projects/domain-model.md` and
`docs/projects/modern-work-vocabulary/terminology.md` for canonical vocabulary.
Read `AGENTS.md` first and follow its routing; do not preload `.agents/rules/`.

## What to verify (with file:line evidence)

1. For every row of the plan's §7 feature matrix and every capability in §4:
   is it existing / partial / missing **today**? Cite the owning file(s).
   Flag every place the plan claims something exists that does not, or calls
   something missing that already exists (e.g. selection, bulk endpoints,
   command palette, keyboard shortcuts, revision/version fields, outbox/event
   bus, filter models, rank/position semantics, saved views, issue search).
2. Real paths for every file the plan names (§9, §12, §46, Phase 0). Replace
   `apps/*` paths with the actual route handlers, MCP tool files, and app
   data-fetching modules.
3. Architecture assumptions in §6, §8, §30, §31, §32: Is there already a
   central issue mutation service? How are events/activity written today
   (same transaction? outbox?) How is `blocked` computed/stored? What does
   `position` scope to? Is `teamId` optional and how are workflow states
   scoped (tenant vs team)? Which permission vocabulary exists (§37) and
   where is it enforced? Is there an existing undo or optimistic-update
   pattern and which data-fetching library does the app use?
4. Data model specifics: relation types actually stored, dependency types,
   reminder/follower/attachment models, development-link fields, event type
   names currently emitted (compare with §17.2).
5. Conflicts with repository rules: AGENTS.md boundaries (Projects rules in
   `src/server`; Next.js and MCP are adapters; Core owns identity/flags;
   Executions on Runs; retired Live views/native checklists must not return).
   Note especially §22's "Live View" wording against that rule.
6. Sequencing and sizing: are phases ordered by real dependencies? Are any
   phases already partially delivered (check `docs/delivery/`, `plans/`,
   `docs/projects/`, recent `git log --oneline -60`)? Is anything in the plan
   out of scope per §48 but required by an earlier phase?

## Deliverables (write only these files)

- `docs/delivery/issues-parity/plan.md` — the **refined plan**. Keep the
  original's intent, clean-room boundary, and product choices (§49) unless the
  code gives a concrete reason to change one (say why). Replace the baseline
  section with a verified baseline at `96f01d0b` (table: capability · status ·
  owning files · notes). Correct every wrong path and assumption inline. Tighten
  the phase plan and PR breakdown to the real code: for each PR list the files
  it touches, schema/migration needs, verification commands, and dependencies.
  Mark decisions that genuinely need the user as **Open question** (keep these
  few). Remove content that duplicates existing capabilities.
- `docs/delivery/issues-parity/review.md` — findings, ranked by impact: each
  with the plan section, what the plan says, what the code shows (file:line),
  and the change made in `plan.md`.
- Local report `.876/delivery/reports/issues-parity-plan-review.md`: files
  written, key decisions, what you could not verify.

## Constraints

- Do **not** modify any code, schema, tests, config, or other docs. Do not commit,
  push, run migrations, or start servers. No `pnpm install`.
- Read-only commands are fine (`rg`, `git log`, `git show`, `sed -n`).
- Do not copy Linear text or assets; refer to behaviour only.
- Prefer precise, skimmable markdown (tables, short bullets) over prose. The
  refined plan should be no longer than needed — cut padding.
- Finish Projects reporting (execution_report_submit final, then session_end
  with changedPaths) before writing the local report file, then exit.
