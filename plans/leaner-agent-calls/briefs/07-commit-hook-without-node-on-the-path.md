# Commit hook without node on the path

## Objective

A commit in this repository works in a shell that has no `node` on its path, when node is installed for the user.

## Scope

- `.githooks/commit-msg`
- New: `scripts/git-hooks/find-node.sh`

## Current code

```sh
#!/bin/sh

node scripts/check-ai-attribution.mjs --message-file "$1"
```

The wrapper `876-projects-mcp` already finds node. Its source is in this repository: `git grep -ln "fnm_root"`. Read how it does it.

## Requirements

- `find-node.sh` is POSIX `sh`, not bash. It is loaded with `. scripts/git-hooks/find-node.sh` and changes `PATH` only when `command -v node` finds nothing.
- It looks in this order, and takes the first folder with an executable `node`: `$HOME/.local/share/fnm/aliases/default/bin`, the newest `$HOME/.local/share/fnm/node-versions/*/installation/bin`, the newest `$HOME/.nvm/versions/node/*/bin`, `$HOME/.volta/bin`, `/opt/homebrew/bin`, `/usr/local/bin`.
- "Newest" compares versions, so that `v22.9.0` comes before `v22.13.0`. `sort -V` does not exist on every system: when it fails, use the last name in the normal order.
- When nothing is found, the hook ends with 1 and prints: `commit-msg: node was not found. Add it to PATH, then commit again.` It never lets a commit pass without the check.
- Paths with spaces work. `HOME` may be unset.

## Constraints

- Change only what this Brief names. Do not reformat or move other code.
- Do not commit, push, stash, switch branches or start other agents. The orchestrator commits after a review.
- No compatibility paths and no version fields.
- Follow `.agents/rules/testing.md`. Never weaken a test to make it pass. If an old test expects the long answer, change it and name it in the report.
- If a line named here has moved, search for the function name. If the function is gone, stop and write that in the report.

## Out of scope

Other scripts, and the check itself.

## Verification

Run these by hand in a temporary folder, and write the output in the report. No permanent test is needed.

1. `env -i HOME="$HOME" PATH=/usr/bin:/bin sh .githooks/commit-msg <file with a good message>` ends with 0.
2. The same with a message that the check refuses ends with 1.
3. The same with `HOME=/nonexistent` prints the message and ends with 1, on a machine without node in the last two folders.
4. `sh -n` on both files.

## Deliverables

The two files and `plans/leaner-agent-calls/reports/07-commit-hook-without-node-on-the-path.md`.
