# Brief (Sonnet): live view shows each AI workflow shape and its reports

Checkout: /root/projects/876-projects, branch `feat/runs-and-workflow-views` (already checked out). Codex is editing server, SDK, MCP, CLI and `src/app/**` on the same branch at the same time: **only edit `src/features/agents/**` and `src/features/home/**`**. Commit only your paths (`git add src/features/agents src/features/home`; never `git add -A`, reset, stash or switch branches). Do not push.

## Context
Live cards: `src/features/agents/presence/` (`live-scope-card.tsx`, `agent-row.tsx`, `execution-list.tsx`, `task-blocks.tsx`, `adapter.ts`, `identity.ts`, `live-delivery.css`). Data: `AgentSession` in `sdk/src/types/agent-sessions.ts`, which now has optional `report: { id, status, result, title, submittedAt } | null` (latest Execution Report; server fill-in is landing in parallel, so treat `undefined` as "unknown", not "missing"). Live view shows only live work; finished agents go in the "Earlier" dropdown. Users run 876 with any harness (Claude Code, Codex, OpenCode, Gemini, Muse Code…), solo or orchestrated.

## Build
1. **Workflow shape**, derived in `adapter.ts` from the session tree (no new API):
   - `solo`: no children → compact card: avatar, assignment title, current task, progress. No "Current"/worker section.
   - `orchestrated`: root with ≥1 child → lead row, worker avatar strip with counts, live workers list (exists; keep it).
   - `chain`: a child that itself has children (depth ≥ 2), or workers started strictly one after another (each starts after the previous ended) → show workers as a vertical timeline (connector line, step dots) instead of a flat list.
   Put the shape on `PresenceCardModel` and switch layout on it.
2. **Report markers**: finished workers (in Earlier and the timeline) show a small "Report" chip (final = good tone, partial = neutral) whose title is the report title; a delegated worker (depth ≥ 1) that ended with `report === null` shows a warn-tone "No report" chip. `undefined` shows nothing.
3. **Alive**: live avatar ping already exists; add a subtle animated stripe on the in-progress progress segment and a gentle fade/slide when a worker moves to Earlier. Respect `prefers-reduced-motion` (CSS in `live-delivery.css`).
4. **Mobile**: 390 px width, no nested padded cards, names wrap (≤2 lines), meta wraps; tap targets ≥ 32 px.
5. Copy: say "Run" where cards say delivery.

## Done when
- Tests in `src/features/agents/agents-page.test.tsx` cover: solo layout has no worker section; chain renders a timeline; "No report" on an ended worker with `report: null`; Report chip for a final report; nothing for `undefined`.
- `pnpm exec vitest run src/features/agents src/features/home` passes; `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p .` exits 0; no new `eslint-disable`.
- Commit on the branch. Reply with: files changed, test counts, and anything you could not do.
