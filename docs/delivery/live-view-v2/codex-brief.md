# Brief (Codex gpt-6.1-sol): Live view v2 — spec, then Phase 1

Checkout: `/root/projects/876-projects`, branch `feat/live-view-v2` (already checked out).
A Command Code agent is writing `docs/delivery/live-view-v2/harness-contracts.md` at the
same time: **do not edit that file**. Never commit, push, reset, stash or switch branches —
the orchestrator commits. Read `AGENTS.md` and follow its routing (frontend + api indexes).

Track this in 876 Projects if your `876-projects` MCP connects: create one issue
"Live view v2: hierarchy, lifecycle, reliability", establish your session on it, keep its
todos current, end the session when done. If the MCP is unavailable, say so in the report.

## Why

The user's complaints, from screenshots of Home → Agents (`src/features/home/**`,
`src/features/agents/**`):

1. Every running agent is listed flat. Sub-agents ("general-purpose", "Sonnet: fix…",
   "Codex: fix…") appear as their own rows/cards instead of only inside their
   orchestrator's card.
2. A new Live card appears for every user message sent in the same harness session.
3. Stale records: "Telemetry lost 1h ago" cards linger, cards stay up for closed issues,
   finished or unrelated agents stay visible. Agents do not clean up after themselves.
4. Titles like "Agent session", "claude-code session", "orchestrator", "general-purpose".
   They are meaningless.
5. The progress bar mixes solid green segments with animated diagonal "barber-pole"
   stripes. The user dislikes the stripes and the mismatch.
6. Reasoning effort is shown as signal bars ("▂▄ Low"). That cannot express
   `minimal/low/medium/high/xhigh/max` or "none", and it reads like signal strength.
7. Todo lists show without saying which agent owns them.
8. The model and harness names and logos are wrong or missing ("Claude Opus 5 5", no model
   shown, Codex shown as "Claude Code · Worker"). New, stealth or pre-release models must
   still display sensibly.

Product intent: Live is a **snapshot** of what agents are doing, not a transcript or a
remote control. It has to scale from one agent to thousands, with no AI-usage cost
(capture is server/hook-driven, not agent prose), and setup has to be simple:
set up → verify → repair → continue.

## Part A — spec (write first, keep it tight: about 250–400 lines)

Write `docs/delivery/live-view-v2/spec.md`. Base it on the current code and docs
(`docs/projects/mcp-agent-guide.md`, `docs/architecture/projects-delivery-lifecycle.md`,
`docs/projects/domain-model.md`, vocabulary, `src/server/modules/{agent-sessions,harness-sessions,agent-capture,delivery,run-tasks}`,
`mcp/src/agent-instructions.ts`, `cli/src/integration/**`). It must decide:

- **Workflow taxonomy.** Solo; orchestrator → parallel sub-agents; sequential chain;
  dynamic fan-out (an agent spawning more and more agents); cross-harness delegation
  (Claude → Codex/opencode/Command Code CLIs); handoff to another machine or the cloud.
  Map each one onto Run / Execution / RunTask. Every non-root Execution belongs to its
  root's Run and renders only inside the root card.
- **Presence lifecycle and the definition of start and done.** A presence (Live card)
  exists only once work has started: an issue is claimed, or the first todo or plan is
  written against an issue/goal, or the first edit is made. Chatting, testing or
  unrelated sessions produce no card. Planning against an issue *does* show, with stage
  Planning. One harness session maps to one presence. New prompts reuse it. Switching to
  a different issue in the same session closes the old Run and opens a new one. Define
  the server-side timeouts: live → quiet → lost → auto-ended. Closing an issue ends its
  presences. Lost and ended cards leave Live (they go to a collapsed "Recent" section
  or to Runs).
- **Stages.** A fixed vocabulary for the stage chip (e.g. Planning, Researching,
  Designing, Implementing, Verifying, Reviewing, Shipping, Waiting on you, Blocked, Done),
  how each is derived (server-inferred first, then agent-declared), and what an
  orchestrator reports versus a worker.
- **Identity.** Display name = the assignment (task description/issue title), never the
  agent type. Agent type ("general-purpose", "Explore") is secondary metadata. The model
  is resolved server-side from the harness payload's exact model id. Unknown ids degrade
  to the raw id, prettified, plus the provider inferred from the id or route, plus a
  generic mark. Never fabricate a name. Note an optional cached external catalog
  (models.dev / OpenRouter list) as Phase 2.
- **Reasoning effort.** A text chip with an ordinal scale that handles any level string,
  including unknown and none.
- **Phases.** Phase 1 = this brief. Phase 2 = harness adapters capture todos, sub-agent
  start/stop and model ids from hooks (Claude Code TodoWrite/Task tools,
  SubagentStart/Stop; Codex `update_plan`; opencode `todowrite`) so liveness and todos
  stop depending on the agent remembering. Phase 3 = instructions and setup
  simplification (setup → verify → repair → continue, sub-agent inheritance of the
  parent session via env/brief, multi-harness MCP setup offer) plus real progressive
  docs. Future = devices/handoff, remote control.

Respect the AGENTS.md rule "Retired Live views/native checklists must not return as a
parallel model": everything stays on Runs/Executions/RunTasks.

## Part B — implement Phase 1

1. **Hierarchy.** The Live list (home + agents page) returns and renders root Executions
   only. Children render only inside the expanded root card. Collapsed, the card shows an
   avatar stack of the child agents' model marks plus "N agents · x live · y done".
   Fix the server query/mapper if it returns children as roots (for example, children
   whose parent link is missing but that share a Run). Add tests.
2. **One presence per harness session.** Find where a new session/presence is created on
   each user prompt (likely the `UserPromptSubmit` hook path in `cli/src/integration/**`
   or `harness-sessions` service). Make it idempotent on the harness session id: reuse the
   open session and just record activity. Add a test.
3. **Stale cleanup.** Make liveness server-derived and time-bounded. Executions with no
   activity past the lost threshold are auto-ended (outcome `abandoned` or the existing
   equivalent), lazily on read and/or in the existing reconciliation/retention path (no
   new cron infra). When an issue closes, its open executions end. Live excludes ended
   items, and lost items move to a collapsed "Recent" group. No schema change unless
   unavoidable. If one is needed it must be additive, with a migration in
   `prisma/migrations`. Do not apply it.
4. **Titles.** Use the assignment/issue title. Fall back to "<harness> · <issue key>"
   and never to "Agent session", "<harness> session", or the agent type string.
5. **Progress bar.** One refined component for every place it appears: a thin continuous
   track with done segments solid, the active segment a soft pulsing fill of the same hue
   (a gentle opacity/shine sweep, `prefers-reduced-motion` respected), and pending in
   neutral. No diagonal stripes anywhere. It must look right in light and dark mode and
   when there are many steps (25+): collapse into a continuous bar with tick marks
   instead of tiny dots.
6. **Reasoning chip.** Replace the signal-bar icon with the spec's chip
   (`reasoning-label.ts` and its consumers). Handle unknown strings.
7. **Todo ownership.** Every todo list shows its owning agent (model mark + name). The
   root card's list is the orchestrator's own. Each child's list sits under that child.
8. **Model/harness name fixes** in `presence/identity.ts`: "Claude Opus 5 5" must become
   "Claude Opus 5.5". GPT ids map to OpenAI, never to the Claude harness. Unknown ids get
   a prettified raw id. Extend `identity.test.ts`.

Keep the UI consistent with the existing design system (`src/design-system/**`), and keep
the diff focused. Don't refactor unrelated code.

## Done when

- `pnpm exec vitest run --config src/server/vitest.config.ts` passes (socket EPERM in your
  sandbox is expected — say so). `pnpm exec vitest run src/features/agents src/features/home`
  passes. `pnpm --filter ./cli exec vitest run` and `pnpm --filter @876/projects-mcp exec vitest run`
  pass if you touched them.
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p .` and
  `-p src/server/tsconfig.json` exit 0. Judge by exit code.
- `grep -rn "eslint-disable"` over your changed paths finds nothing new.
- Write the report to `docs/delivery/live-view-v2/codex-report.md`: files changed,
  decisions, test counts before/after, verification output summary, and what is left for
  Phases 2–3. Then exit.
