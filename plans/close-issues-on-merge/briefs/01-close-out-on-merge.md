# Close-out on merge in finalize, rule text and wrapper node lookup

Issue: PROJ-323
Repository: /root/wt/close-on-merge (branch fix/close-issues-on-merge). Edit only there. Do not commit.
Decisions: D01 in `plans/close-issues-on-merge/decisions/`.
Read `AGENTS.md`, `cli/README.md` and `plans/close-issues-on-merge/plan.md` first.
Write your report to `plans/close-issues-on-merge/reports/01-close-out-on-merge.md`.

## Objective

After an orchestrator merges a pull request, one command, `eight76 run finalize --pr <url>`, closes every
Issue the pull request delivers, completes each Goal whose Issues are all closed, removes the merged
branch's worktrees and ends the Run's sessions. It works when 876 Projects has no GitHub connection.

## Current code

- `cli/src/run-finalize.ts` (2125 lines). `RUN_FINALIZE_USAGE` (line 173) requires `--run`.
  `parseGitHubPrUrl` (668), `defaultRunGh` (933) and `collectPrCommitFromGitHub` (947) already call `gh`.
  `listRunWorktreesFromHost` (1025) finds worktrees registered to the Run through the daemon journal;
  `removeWorktreeSafely` (1130) removes a clean one.
- `apps/api/src/modules/delivery/delivery.run-finalize.ts`. Lines about 365 to 530 resolve `prState`.
  `prStateFromReconcile` becomes true only when GitHub reconcile returns a state (about line 493).
  Lines about 709 to 720: only when `prState === 'merged' && prStateFromReconcile`, it calls
  `advanceForDeliverySafely(organizationId, [run.issueId], 'done', { type: 'system', id: 'run-finalize' })`
  and `cascadeGoalStatusForIssueSafely` for that one Issue. Phase Issues and Issues named in the PR are
  never touched. The Run then advances to `verifying` and completes.
- `apps/api/src/modules/development-links/development-links.github.ts` `reconcileSignedMerge` closes only
  Issues that already have a development link for the PR URL. Leave it as is.
- `apps/api/src/modules/delivery/delivery.status-cascade.ts`: `cascadeGoalStatusForIssue` (about 1630) and
  `cascadeGoalStatus`. Confirm a Goal moves to `completed` when all its Issues are Done or Canceled. If it
  does not, make it.
- Rule text: `sdk/src/guidance/seed.ts` entry `projects/delivery-lifecycle` (about line 860) and its copy
  `.agents/rules/projects/delivery-lifecycle.md`. The bullets "Issue status is live" and "Statuses flow on
  their own" tell agents that 876 closes Issues automatically.
- Wrappers: `scripts/agent-tools/eight76` (line 30, `exec node "$entry"`) and
  `scripts/agent-tools/876-projects-mcp` (line 23). A harness started without fnm on PATH fails with
  `node: not found`; Claude Code reports the MCP as "Connection closed".

## Requirements

1. CLI merge evidence. When `--pr` is given, `run finalize` reads `gh pr view <url> --json
   state,mergedAt,mergeCommit,baseRefName,headRefName,title,body`. If the state is `MERGED`, it fetches
   the base branch and checks `git merge-base --is-ancestor <mergeCommit> origin/<base>` in the current
   repository. It sends `{ prUrl, state: 'merged', mergeCommitSha, mergedAt, source: 'client-gh' }` and
   the PR title and body to the API. If `gh` is missing or unauthenticated, it prints which and continues
   without evidence.
2. `--run` becomes optional with `--pr`. Without it, finalize uses the calling session's Run (the same
   lookup `projects_context` uses). With neither, it exits with a message naming `--run`.
3. API acceptance (D01). In `delivery.run-finalize.ts`, extend the finalize input schema with the optional
   evidence. When GitHub reconcile gives no state, a `merged` client evidence sets `prState = 'merged'`
   and allows the Done transition. Reconcile, when it answers, wins over client evidence. Record the
   evidence source in the finalization receipt or step detail.
4. Issues closed on merge. Build the set: the Run's Issue, every Issue linked to the Run's Plan phases or
   Briefs, and every Issue key matched in the PR title and body (`\b[A-Z][A-Z0-9]+-\d+\b`) that resolves in
   the same organization. Move each to Done with `advanceForDeliverySafely(..., 'done', { type: 'system',
   id: 'run-finalize' })` (forward-only, Canceled untouched), then cascade the Goal of each moved Issue.
   Report the moved, already-closed and unresolved keys as a finalize step `issues`.
5. Goals. A Goal completes when its last open Issue is Done or Canceled. Report completed Goals in a
   finalize step `goals`.
6. Worktrees and branch. In addition to Run-registered worktrees, remove every clean linked worktree of the
   current repository whose branch is the PR's `headRefName`, then delete that local branch if it is
   merged. Dirty worktrees are reported, never removed.
7. Sessions. Finalize ends the Run's open sessions after the Issues close, so the board shows nothing for
   the Run.
8. Rule text. In both the seed and `.agents/rules/projects/delivery-lifecycle.md`, replace the two bullets
   with: the orchestrator verifies the work before merge; merging is acceptance; right after merging, the
   orchestrator runs `eight76 run finalize --run <id> --pr <url>`, which closes the Run Issue, phase Issues
   and every Issue named in the PR, completes the Goal when its Issues are closed, removes worktrees and
   ends sessions; In review means a PR is open, never "waiting for the owner"; if finalize cannot close an
   Issue, the orchestrator closes it and its Goal by hand before ending its session. Keep the other bullets.
   Update the seed `summary` to match. Keep the header comment format of the `.md` copy and bump nothing else.
9. Wrappers. Before `exec node`, if `node` is not on PATH, use the fnm default
   (`$HOME/.local/share/fnm/aliases/default/bin`), then the newest `$HOME/.local/share/fnm/node-versions/*/installation/bin`,
   then `/usr/local/bin`. In the MCP wrapper, error text stays on stderr.

## Constraints

- No version fields, no compatibility aliases. Do not change `reconcileSignedMerge`.
- Do not edit `/usr/local/bin`, `/etc/876` or `~/.local/bin`; the orchestrator installs.
- Another orchestrator may edit `cli/src/daemon/`; keep changes there to what Requirement 6 needs.

## Verification

- Vitest for touched files: `cli/src/run-finalize*.test.ts`, `apps/api/src/modules/delivery/*run-finalize*.test.ts`,
  `delivery.status-cascade` tests, and `sdk/src/guidance/*.test.ts`. Add tests for: client evidence accepted
  without reconcile; reconcile overrides client evidence; PR-named keys closed, Canceled untouched, unknown
  keys reported; Goal completes when the last Issue closes; worktree on head branch removed when clean,
  kept when dirty.
- `pnpm --dir cli typecheck`, `pnpm --dir sdk typecheck`, and the API typecheck.
- `bash -n` on both wrappers, and run `env PATH=/usr/bin:/bin scripts/agent-tools/eight76 --help` (with
  `PROJECTS_REPO_DIR` pointing at a built checkout if needed) to show node is found.

## Deliverables

Code and tests on the branch, and the report listing changed files, test and typecheck results, and
anything left undone.
