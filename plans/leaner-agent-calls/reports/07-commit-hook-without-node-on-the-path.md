# Node lookup in the commit hook

Brief: `07-commit-hook-without-node-on-the-path` (`impbrf_01a2acda2e757757968c47d936f2c79b`)
Execution: `agex_01a2acddaf2877b89364fa7346cb03b5`

## Summary

The commit hook now finds a user-installed Node runtime when `node` is absent from `PATH`. If no runtime is available, it prints the required message and exits with status 1, so a commit cannot bypass the AI attribution check.

## How it works now

`scripts/git-hooks/find-node.sh` is sourced by `.githooks/commit-msg` only when `command -v node` finds nothing. It checks the fnm default alias, the newest fnm version, the newest nvm version, Volta, Homebrew, and `/usr/local/bin`, in that order, and prepends the first directory with an executable `node` to `PATH`. Version directories are sorted with `sort -V`; when that fails, the helper falls back to normal sort order. Quoted paths preserve spaces, and an unset `HOME` skips user-specific locations. The hook checks `command -v node` after sourcing; if no runtime is found, it writes `commit-msg: node was not found. Add it to PATH, then commit again.` to standard error and exits 1.

## Changes

- Updated `.githooks/commit-msg` to source the node finder and fail closed with the required missing-node message.
- Added `scripts/git-hooks/find-node.sh` with the required lookup order, version sorting, fallback stage, space-safe quoting, and unset-`HOME` handling.

## Changed files

| File                             | Change                                                              |
| -------------------------------- | ------------------------------------------------------------------- |
| `.githooks/commit-msg`           | Sources the node finder and exits 1 when Node is unavailable        |
| `scripts/git-hooks/find-node.sh` | Adds an executable Node directory to `PATH` when the shell has none |

## Verification

| Command                  | Check                                                                                                                                                          | Result                                                                               | Status                                                                               |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| Good commit message      | `env -i HOME="$HOME" PATH=/usr/bin:/bin sh .githooks/commit-msg /tmp/tmp.HGvnU3wtBE/good-message`                                                              | Exit 0                                                                               | Observed                                                                             |
| Refused commit message   | `env -i HOME="$HOME" PATH=/usr/bin:/bin sh .githooks/commit-msg /tmp/tmp.HGvnU3wtBE/bad-message`                                                               | Exit 1; printed the AI attribution failure for `Generated with Codex`                | Observed                                                                             |
| Missing Node runtime     | `unshare -m sh -c 'mount -t tmpfs tmpfs /usr/local/bin; env -i HOME=/nonexistent PATH=/usr/bin:/bin sh .githooks/commit-msg /tmp/tmp.HGvnU3wtBE/good-message'` | Exit 1; printed `commit-msg: node was not found. Add it to PATH, then commit again.` | Observed; the host has `/usr/local/bin/node`, so a private mount namespace masked it |
| Shell syntax             | `sh -n .githooks/commit-msg && sh -n scripts/git-hooks/find-node.sh`                                                                                           | Both exited 0 (`syntax ok`)                                                          | Observed                                                                             |
| Version order and spaces | Temporary fixtures with `v22.9.0`, `v22.13.0`, a non-executable `v22.14.0`, and spaces in `HOME`                                                               | Selected `v22.13.0`                                                                  | Observed                                                                             |
| `sort -V` fallback       | Temporary `sort` that rejects `-V`                                                                                                                             | Selected `v22.9.0`, the last name in normal order                                    | Observed                                                                             |
| Existing Node on `PATH`  | Temporarily prepended a fake Node directory                                                                                                                    | `PATH` unchanged; the existing Node remained selected                                | Observed                                                                             |
| Unset `HOME`             | `env -i PATH=/usr/bin:/bin sh -uc '. scripts/git-hooks/find-node.sh; command -v node'`                                                                         | Resolved `/usr/local/bin/node` without error                                         | Observed                                                                             |

## Deviations

- Check 3 in the Brief asks for a machine without Node in the last two lookup locations. This host has `/usr/local/bin/node`, so I ran the check in a private mount namespace with `/usr/local/bin` masked instead of changing the host filesystem.
- No permanent test was added, as the Brief states one is not needed.

## Follow-up actions

- The orchestrator should review and commit the two code changes and this report.
- The two documentation Run drafts (`module:./.githooks` and `module:./scripts/git-hooks`) publish during merge reconciliation; `docs.check` continues to list their informational requirements as open until then.
