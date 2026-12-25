# Handoff

## Current state

2026-12-25 00:43 UTC. Two plans run at once. Nothing is committed from any local worker yet.

- `low-friction-agent-launches` (PROJ-1271), this folder, in 876-projects. Claude Duet does Phases 1 to 12; it had pushed nothing by 00:41.
- `reported-product-defects` (CORE-205) in the 876 repository, worktree `/root/wt/reported-product-defects` on hz-main.

## Active executions

| Work | Machine and folder | Account |
| --- | --- | --- |
| Phase 14, 15, 17 of this plan | powerhouse `/root/wt/lfl-14`, `lfl-15`, `lfl-17` | claude4 |
| Phase 18, 19 of this plan | powerhouse `/root/wt/lfl-18`, `lfl-19` | claude2 |
| Phase 1, 4 of the defects plan | burst `/root/wt/rpd-1`, `rpd-4` | claude4 |

## Outstanding

- Defects plan, Phases 2, 3 and 5: not started. Worktrees `rpd-2`, `rpd-3`, `rpd-5` are ready on burst.
- Phase 16 here starts after Duet's Phase 1 is merged.
- When a worker ends: read its report and `git diff --stat`, then the risky files; run the checks its Brief names; commit on its branch; open a pull request into the integration branch. Nothing goes to main yet.
- When claude4 reaches its limit, its workers stop with their changes on disk. Launch the same Brief again after 05:30 UTC.
- Put powerhouse back to 8 workers: delete `~/.876/machine.json` there.
- The owner deletes the server `burst` (Hetzner, about 5.33 euro a day) when done. Save unfinished work first, and ask before deleting.

## Resume steps

1. Launch only on the machine itself: `ssh <machine> "cd <folder> && eight76 delegate claude --brief <id> --account <account> --model claude-sonnet-5-6 --effort high --cwd <folder> --parent <your session> --access trusted"`. Brief ids are in each plan's `manifest.json`.
2. Before a launch, check the account's email with `CLAUDE_CONFIG_DIR=<folder> claude auth status`.
3. Check Duet's work every 12 minutes: `gh pr list -R 876-workspace/876-projects --base feature/low-friction-agent-launches`.
