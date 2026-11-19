# Handoff: ecosystem docs engine (PROJ-250), 2026-11-19 04:45 UTC

From: Claude (main account, hz-main, out of weekly quota). To: claude2 orchestrator on foxy-boxy, working through the night until the plan is finished, PR #148 is merged and prod is redeployed.

## Why this plan exists (read this first)

The owner was tired of context being lost between 876 (monorepo), 876 Projects Community and 876 Projects Cloud. Agents in the monorepo kept writing to `docs/` folders and overwriting old plans, because they saw those folders and took them as the convention. The owner wants:

1. **One ecosystem policy in every repo** (876, 876-projects, any new repo): same guidance, MCP always used, plan folders standardised, and the same cleanup for every agent on both machines (stop workers, remove worktrees and temp files).
2. **No docs in any codebase.** No docs sites (876-docs.vercel.app was deleted), no `docs/` folders, no `plans/` folders after a run. Documentation lives only in 876 Projects, per project, and is progressive: document only what you touch.
3. **Plans stay fresh.** A completed plan is read-only. A later run writes a new plan and links the old one (`plan.supersede`). Decisions become records. At the end of every run, finalize imports the plan and decisions, links the PR, checks docs, cleans up, and deletes the plan folder.
4. **A Stripe-quality documentation engine.** Reading any project's docs in 876 Projects should feel like Stripe's docs: sidebar of operations, continuous reference with a sticky code panel, attributes with child dropdowns, different page formulas for API reference, SDK reference, guides and internals. Authored docs are Markdoc with an allowlisted, validated tag set, a formula any AI can follow (D03). Four layers per project: Guides, Reference, Internals, Operations (D04).
5. **Docs on for every project**, approval off; clients, deliveries, time and finance stay optional modules (D07).

The plan is `plan.md`; decisions D01-D11 are in `decisions/`; the reader and tag spec is `research/docs-engine-spec.md`; the docs inventory is `research/inventory.md`.

## State

Repo `/root/projects/876-projects` on hz-main, branch `feature/ecosystem-docs-engine`, PR https://github.com/876-workspace/876-projects/pull/148 (open). Pushed through `fc31370a`.

| Phase | State | Commit |
|---|---|---|
| 0a spec, 0b inventory | accepted | earlier |
| 1 wording | done earlier | earlier |
| 1 wiring | accepted | 29791340 |
| 2 run finalize | accepted (3 review rounds) | a585b1c4 |
| 3a archive API (+ follow-ups) | accepted | bbd0cffb, 3d6efd1d |
| 3b docs default on | accepted | a09f4337 |
| 3c maintainer bulk UI | **written by Neon, not reviewed** (`reports/03c-maintainer-ui-neon-report.md`), files uncommitted: `src/features/docs/docs-bulk-*`, `src/app/api/projects/[projectId]/docs/pages/` and whatever its report lists | — |
| 4 reader | accepted | 22a4cd9d |
| 5a Markdoc registry + validation | accepted | a585b1c4 |
| 5b renderers, layers, toggle | accepted | 05f2254f |
| 6 generated references, Markdown export, llms.txt | accepted | fc31370a |
| 7 migration | **running** (see below) | — |
| 8 parity proof + browser check | pending | — |
| 9 progressive docs, upload, finalize | pending | — |

876 monorepo: branch `feature/ecosystem-docs-engine` (aea3ccbe1, pushed) enrolls it with `.876/project.json`. 876-projects-mobile: local commit 8ea76ef on the same branch name; its GitHub remote returns "repository not found", so it is not pushed.

## Running now on hz-main (started by the previous orchestrator; you own them now)

All workers are launched directly with `agy ... --print` (not eight76) because delegation is broken (PROJ-265). Logs in `/tmp/ede-neon/`. A worker is finished when its log contains `"event":"result"`; `"status":"ERROR"` with "Individual quota reached" means it stopped on quota.

| What | Account | Log | Next |
|---|---|---|---|
| Phase 7 writer, group **core** (CORE, CONS, ENT, PERS, UI) | agy2 Neon xhigh | `p7b.log` | — |
| Scheduler: Phase 7 writer group **proj** (PROJ, CLOUD) at 05:05 UTC on agy3, then group **apps** (INV, BILL, COMM, DOC, STOR, WORK, TIME, WID, CRM) at 05:19 UTC on agy1 | — | `p7a.log`, `p7c.log` | — |
| Three cross-review chains (`/tmp/ede-neon/chain.sh`): agy3 reviews **apps** after proj+apps finish; agy1 reviews **core** after apps+core; agy2 reviews **proj** after core+proj. They fix staged pages and write `reports/07-<group>-review.md` | agy1-3 Neon | `rev7-<group>.log` | — |

Writers write only to `plans/ecosystem-docs-engine/staging/<KEY>/<layer>/<slug>.md`, validated with the Phase 5a validator. Nothing is written to production yet.

## What to do, in order

1. **Presence:** `projects_context`, then `projects_session start` (role orchestrator, issue PROJ-250). If delegate.start still fails (PROJ-265), keep launching agy directly as above.
2. **Review 3c** with Sonnet (read-only reviewer prompt like `reports/05b-review.md` was produced from), fix with Neon, rerun `pnpm vitest run src/features/docs`, commit only 3c's files, push.
3. **Phase 7, when writers and cross-reviews finish:** check each report; every page validates; every `rewrite` file in `research/inventory.md` is covered. Commit the staging folder.
4. **mcp/** items** once the mcp-tool-surface run (another orchestrator) has landed on main: register `docs.archive`, `docs.restore`, `docs.delete` (destructive) next to `docs.write`; apply the MCP context-resolution change written in `reports/01-policy-wiring-neon-report.md` "Notes for the orchestrator". Rebase/merge main into the branch first. If that run has not landed by the end of the night, merge without them and open an Issue for each.
5. **876-ecosystem block:** only 876-projects' AGENTS.md has `<!-- BEGIN:876-ecosystem -->`. Add the identical block to 876's and 876-projects-mobile's AGENTS.md on their `feature/ecosystem-docs-engine` branches (the doctor's charter check from Phase 1 should pass in all three). `eight76 guidance sync` did not write it and its `check:instructions` scans `.projects-source/` (file a PROJ Issue for that).
6. **Phase 8:** parity proof (same small task in 876, 876-projects and a fresh repo, on two harnesses, both machines) and a browser check of the reader (continuous reference mode, scroll-spy, code panel, toggle, maintainer bulk actions). `next build` needs ~6 GB heap; check `df -h /` and memory first.
7. **Merge PR #148** when 3c, 7 and 8 are in and checks are green (there were no CI checks on the branch at 04:40; if none ever appear, merge after your own test run). Merge 876's `feature/ecosystem-docs-engine` too.
8. **Deploy** (owner said "merge the pr and redeploy"): follow `plans/preferences-and-planning-records/briefs/final-hosted-fix-handoff.md` (vercel.mjs build api, `deploy --prebuilt --archive=tgz --scope efesto1`) and the Netlify rule (straight to prod, verify locally first). Apply the three new migrations to prod: `20261118180000_run_cleanup_receipt`, `20261118182000_docs_page_archive`, `20261119010718_docs_default_on`. Re-pin 876-projects in the 876 monorepo as earlier runs did (#970-#973 pattern).
9. **After deploy, Phase 7 upload:** write every staged page into its 876 Projects project with `docs.write` (now validated server-side), enable docs on every project, then delete `876/apps/docs`, both `docs/` folders and every merged `plans/` folder (import each as a plan record first with plan.import, final). Never delete `plans/mcp-tool-surface/` while its run is open.
10. **Phase 9:** Progressive Docs pages for everything this plan touched, written by Gemini from the merged code; then `eight76 run finalize --run <id> --pr <url>` for this run (that is Phase 2's own command), which imports this plan, deletes this folder and writes the cleanup receipt.

## Routing rules (owner's standing rules)

- **Never Opus on any agy account.** On agy only Gemini (Neon xhigh is the workhorse) and at most Sonnet. agy1-3 Claude quota is exhausted until ~2026-11-25.
- Neon implements and fixes; Sonnet reviews (on claude2 now). Be very critical of Neon's code: on safety-critical code it needed 2-3 review rounds.
- One worker per file set; workers never commit; the orchestrator reviews, reruns tests and commits explicit paths. No AI attribution lines in commits.
- Gemini quotas: the 5-hour window binds first (one phase-sized job ≈ 20-30% of it). Weekly left at 04:18: agy1 27%, agy2 57%, agy3 71%. Check with `agy -p /usage`, `agy2 -p /usage`, `agy3 -p /usage`. Drain them freely.
- Never stop another orchestrator's workers. Never delete session logs or transcripts of any harness. Clean up everything you start; run `fleet-reap` after workers finish. Disk was 72% at 04:42.
- Don't stall on the owner: pick sensible defaults and keep going.
- Monitor actively: check workers every few minutes, act on failures at once.

## Known defects (filed)

PROJ-251..258, 260-265 (delegation, usage view, Neon profiles, stale usage rows). PROJ-265: delegate.start fails with execution-not-found because the cross-Run token fix (#147) is not deployed; the deploy in step 8 should fix it.

## Reaching hz-main from foxy-boxy

`ssh hz-main` works from foxy-boxy as of 04:44 (key `root@foxy-boxy` added to hz-main's authorized_keys, `Host hz-main` in foxy's `~/.ssh/config`). Run everything for this plan on hz-main (the tree, the agy logins and the logs are there): `ssh hz-main 'cd /root/projects/876-projects && …'`.
