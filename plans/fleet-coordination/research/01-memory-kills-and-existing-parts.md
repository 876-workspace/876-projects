# Memory kills and existing parts

Date: 2026-12-26. Code: `c88e3209b`.

## Kernel log

| Day | Processes ended on hz-main |
| --- | --- |
| 21 December | 29 |
| 22 December | 2 |
| 25 December | 16 |
| 26 December | 6 |

powerhouse: none since 20 December. Two kinds occur. `CONSTRAINT_NONE` is the whole machine: the kernel picks any process. `CONSTRAINT_MEMCG` is one worker that passed the limit of its scope: only that worker's command ends.

On 26 December at 13:30:34 UTC the constraint was `CONSTRAINT_NONE`. The two processes ended were type checks of 2.2 GB and 2.5 GB in `claude4-rc.service`.

## Moving a running process into a scope

Tested on hz-main, systemd 259, with a script that starts two children and moves one:

```bash
busctl call org.freedesktop.systemd1 /org/freedesktop/systemd1 \
  org.freedesktop.systemd1.Manager StartTransientUnit 'ssa(sv)a(sa(sv))' \
  876-adopt-test.scope fail 5 \
  PIDs au 1 "$PID" \
  MemoryMax t 125829120 \
  MemorySwapMax t 0 \
  OOMPolicy s continue \
  CollectMode s inactive-or-failed \
  0
```

Result: `/proc/<pid>/cgroup` named the new scope, `memory.max` held the value, and the child ended with 137 when it passed the limit. The kernel log said `CONSTRAINT_MEMCG`. The parent and the other child went on.

Not tested: a tree of several processes in one call (`PIDs au N ...`), and a user session without root.

## Existing parts

| Part | Where | State |
| --- | --- | --- |
| Rules that recognise heavy commands | `cli/src/guard/signatures.json` | Good |
| Guard on the path of an agent | `cli/src/guard`, `cli/src/daemon/guard-bin.ts` | Installed, on no agent's path |
| Queue of the machine | `cli/src/daemon/queue.ts` | Works, counts commands |
| Measured memory and time for each command | `cli/src/daemon/costs.ts` | Works |
| Scan for heavy commands that did not ask | `cli/src/daemon/proc-scan.ts` | Works, only observes |
| Limit for a worker | `cli/src/daemon/processes.ts` | Works for workers |
| Running and waiting work in the heartbeat | `machineHeavySnapshotSchema` in `sdk/src/machines.ts` | Works |
| Notices to sessions | `ExecutionNotice`, `hook-notices.ts`, `notice-appender.ts` | Works |
| Cleanup of processes and worktrees | `cli/src/daemon/cleanup.ts` | Works, misses idle OpenCode and Antigravity |
| Queue page | `src/features/fleet/queue-page.tsx` | Shows machines and launches |

## Tools

- [Claude Code hooks](https://code.claude.com/docs/en/hooks) can add context after a tool call and can change the input of a tool before it runs. The search result confirmed the events. The page itself was not read.
- [Codex hooks](https://developers.openai.com/codex/hooks) has tool and prompt events, read from `~/.codex/hooks.json` and the repository. A person must trust a hook before it runs. Whether its answer can add context was not confirmed.
- [systemd-oomd](https://www.freedesktop.org/software/systemd/man/latest/systemd-oomd.service.html) ends whole groups by pressure. Not used, see D05.
