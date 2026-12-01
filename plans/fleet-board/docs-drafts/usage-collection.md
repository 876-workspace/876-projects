---
target: Fleet / How usage is collected
status: draft, unpublished
---

# How usage is collected

876 shows how much of each AI account's quota is left, on every machine you use. It reads this from the tools themselves. It never asks a model.

## How a reading is taken

Each machine runs a daemon. About every five minutes (give or take 10%, so machines do not read together) it runs the free status command of each harness:

| Harness | Reader |
| --- | --- |
| agy | the `/usage` JSON |
| Claude | `claude -p /usage` |
| Codex | `account/rateLimits/read` |
| OpenRouter, T3 | their usage windows |

No reader sends a prompt or spends tokens. A harness with no free reader shows `unsupported`. 876 never estimates a value.

Readers run one at a time per machine, each with its own timeout. A failing reader backs off from 5 minutes, doubling up to 1 hour. A reader that needs a login, or is unsupported, is not retried. If a bucket is exhausted and resets more than 5 minutes away, the daemon does not read it again until then.

## One account, once

The page groups readings by login, not by machine. If you are signed in to the same account on two machines, it appears once, with both machines listed. Identity comes from the login the tool reports. Where a tool reports none, you confirm a link yourself: `eight76 accounts` asks, and the link is stored as `linkId`. A shared installation id alone never joins two accounts.

A profile for a harness that can have several logins must name its location (`CLAUDE_CONFIG_DIR`, agy `HOME` or `CODEX_HOME`). Without it, preflight fails with `account-config-required` and the snapshot marks the account `paused`.

## What each account shows

Four separate facts, never merged into one status:

- **Authentication:** authenticated, auth-required or unknown.
- **Quota:** available, exhausted or unknown, per window.
- **Freshness:** fresh, aging or stale, per window.
- **Collector health:** healthy, failing, unsupported or paused.

After a window's reset time passes, it reads `needs verification`. It never jumps to 100%. A window a complete read no longer returns is cleared.

## What is never collected

A reading carries the account label, the bucket, the percent used, the reset time and the time it was observed. It never carries:

- prompts or transcripts
- credentials or tokens
- environment values
- command lines of unrelated processes
- provider email addresses

Process samples are not stored. Your personal accounts and their history are visible to you only. A machine is private to its owner unless the owner shares it with the organization.

## History

The server keeps the latest reading per window, plus a history row only when something changed: the percent moved by a point, the state changed, the reset changed or the window was cleared. Repeated delivery of the same reading changes nothing. Rows older than 90 days are folded into hourly rows, and those are deleted after 12 months. The Usage page draws the last 7 days, at most 40 points per window.

## Quota never blocks a launch

Recorded quota only ranks accounts. A harness-reported quota error is the one proof an account is exhausted, and it updates the reading at once. An out-of-memory kill is never read as quota.
