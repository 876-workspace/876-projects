# 01 Rex behaviour trial (powerhouse, Rex 1.0.1)

Brief: `impbrf_01a28f6638ea75e6a34f499bd6b17ace` (PROJ-991 run 1). Date: 2026-12-19. Machine: powerhouse (ran locally; hostname is `powerhouse`).
Rex: `rex 1.0.1, commit fd6318a2, built 2026-12-03T16:21:45Z, api revision 31 (supports 0 to 31)`. Server: `rex.socket` + `rex.service` (user units, uid 0).

**Verdict: Go with changes.** The three Go tests pass (rows 3 to 5 report exits with codes; no secret found through the env-file path; the memory scope works). Rows 9 to 11 show behaviour the Phase 3 to 5 design must handle. See "Go or no-go".

## Where this report lives, and what could not be done as briefed

- The Brief says to write `plans/rex-execution-runtime/reports/01-rex-behaviour-trial.md` on branch `plan/rex-execution-runtime`. That branch and folder do not exist on powerhouse. `/root/projects/876-projects` is on `fix/catalog-sync-and-request-volume` with other people's uncommitted changes. I was told not to switch branches or commit, so I did not touch the repo. This file is at `/root/rex-trial-report/01-rex-behaviour-trial.md` (outside the scratch directory, which the Brief tells me to delete). Someone needs to copy it into the plan folder.
- `research/rex-on-powerhouse.md` ("read first") is not on powerhouse (searched `/`). Not read.
- Decisions D04, D05, D06, D11 could not be mapped to titles: `plans/rex-execution-runtime/decisions/` is absent. I refer to the Phase 1 Decisions by title, as the Brief's context lists them.
- `ssh powerhouse` failed (`Host key verification failed`), so I ran everything locally.
- Reboot: not run (needs owner approval). Row 10 used stop/start of `rex.service` as the Brief says.
- Process-runtime comparison: not run. I did not launch through `eight76` (it needs a Brief). Compared against `cli/src/daemon/processes.ts` (read only), see the end.
- 876: `projects_session update` timed out twice (50 s, "abandoned"). The Brief and its context loaded fine. No session update took effect that I know of.
- Not tested: output `tee` into a run log and `rex block stream` (Decision "Worker output path under Rex"). They were not in the scenario table.

## Results by scenario

All times from a second consumer that stamps each event line on receipt (`scripts/tsconsumer.sh`), so latency includes about 1 to 2 ms of `date` fork. Events carry no timestamps of their own.

| # | Observed |
| --- | --- |
| 1 | `rex run -s trial --shell=none --json --focus=false --label exec_test1 -- ./worker.sh 0 5` returned in **72.5 ms** wall (rc 0) with `{"window_id":"window:01a28f7e-f959-…","block_ids":["block:01a28f7e-f947-7689-8706-ce2cd3c6a2d5"],"revision":2}`. **No pid in the creation JSON.** The pid arrives in the first `process_changed` event (about 5 ms after `block_created`) and from `rex block call -b LABEL process`. With `--shell=none` and a `#!/bin/bash` script the foreground process is the script itself (`argv0 /bin/bash`, cwd correct). Its PPID is the Rex server. |
| 2 | `-- /nonexistent` with `--shell=none`: **rc 1, stdout empty**, stderr `Error: stream response "control-4" failed: creating "com.superlogical.terminal.shell": creating terminal: fork/exec /nonexistent: no such file or directory (status=500 code=internal)`, in 66 ms. **No block, no window, no events** afterwards (`rex block ls` unchanged). Without `--shell=none` the same bad path **creates a block**, rc 0, and the block reports `child_exited {"exit_code":127,"error":"exit status 127"}`. That block **stays open** (Rex keeps a pane after a quick failure; the skill guide says so). It is a leftover block unless the daemon closes it. |
| 3 | Exit 0: `session_event` → `block_event` `name:"child_exited"`, `payload:{"exit_code":0}` (no `error` key on success). Then `window_closed`, `session_view_changed`, `block_closed`. Latency from the worker's last timestamp to the event at the consumer: **3.9 ms** (shell-wrapped: 4.4 ms). Upper bounds. |
| 4 | Exit 2: `{"exit_code":2,"error":"exit status 2"}`, 5.7 ms. Exit 3: `{"exit_code":3,"error":"exit status 3"}`, 4.8 ms. `--wait` returns the child's code in the process rc: code 2 gave **rc 2**, code 3 gave **rc 3**, with the creation JSON on stdout and `Error: exit status N` on stderr. Rex's own bad command line (`--bogusflag`) also gives rc 2 with `Error: unknown flag` and **no JSON on stdout**. So rc 2 is distinguishable only by stdout: creation JSON present means the child exited 2; absent means Rex failed. |
| 5 | `kill -9 <worker pid>`: `child_exited {"exit_code":-1,"error":"signal: killed"}`, 5.6 ms after the kill. `-1` means "no exit code" (signal). Signal name is only in the `error` string (`signal: killed`; `signal: terminated` for SIGTERM). |
| 6 | Shell-wrapped (default login shell, and `--shell=bash`): the shell `exec`s the script, so the worker pid is unchanged and **`child_exited` fires** with the right code (3 and 0 observed, 4.9 and 4.4 ms). Closed afterwards like `--shell=none`. Only difference seen: the bad-binary case in row 2. |
| 7 | OSC 7501 body is `state=<state>` plus optional `:`-separated `kind=`, `progress=`, `id=`, `app=` (format found by probing; the help text does not give it). Event `program_status_changed {"id":"","record":{"state":S,"updated_at":…,"owner":{"pid":P,"name":"bash"}},"reason":"report"}`. Seen for `idle`, `working`, `done`, `error`, `blocked` with `kind=permission`, `auth`, `question`; `progress=40` gives `"progress":40`; `id=build` gives `"id":"build"`; `app=cargo` adds `app` and `effective_app`. `state=clear` gives `program_status_removed {"ids":["", "build"],"reason":"clear"}`. **Reports with `msg=` or `title=` (plain, `;`-separated, or `%20`-encoded) produced no event at all**, silently. A body without `state=` (plain `working`, `clear`) also produced nothing. Not investigated further: the encoding for `msg`. |
| 8 | Consumer killed, block exited with code 7 while no consumer ran, consumer restarted: **the new consumer received nothing** (0 lines, no snapshot, no replay). Events carry **no sequence number or cursor** (`session_view_changed.revision` is a view revision, not an event cursor). A consumer that stayed up saw the exit (`exit_code 7`). `rex wait` on the closed block: **rc 3, "not found"**; exit code lost. **With `--keep-open` the exit stays queryable**: `rex block call -b exec_keep process` gave `{"last_exit":{"exit_code":4,"error":"exit status 4"}}` and `rex wait exec_keep` after exit returned `{"exit_code":4,…}` with rc 4. |
| 9 | `systemctl --user restart rex.service` with a 90 s worker running: **the worker died** (pid gone within 2 s; `/proc/<pid>/cgroup` was `…/rex.service/terminal-…`, its PPID the server). **No `child_exited` reached any consumer**; both `rex events` exited with `Error: server went away … EOF`. New server pid (1963767 → 2091540). The journal says `restored saved sessions … clean_shutdown=true` and `starting restored blocks blocks=3`, `not replaying creation options on restore dropped="[command path_prepend]"`. `rex ls` still lists the session, and `rex block ls` still lists `exec_survive` **with the same label and block id, but backed by a fresh `/bin/bash`** (new pid, `last_exit: null`). The command was **not** re-run (`worker.log` shows no second start). Looks alive, is not the worker. |
| 10 | `systemctl --user stop rex.service`: same. Worker killed, consumers died with `server went away`, `rex.socket` stayed active, **the next `rex ls` socket-activated the server in 0.14 s**, block `exec_stop` came back as a fresh `bash`. |
| 11 | Parent script starts two children and exits 0 after 2 s. **Plain background child** (`sleep 300 &`): killed when the parent exited (gone; not left running). **`setsid` child with the pty as stdout/stderr**: survived, reparented to the user systemd manager, and **no `child_exited` fired for 15 s**: block stayed listed, `rex wait --for 3s` timed out (rc 1). When I killed the child, `child_exited {"exit_code":0}` arrived 5 ms later and the block closed. **`setsid` child with fds redirected to `/dev/null`**: `child_exited {"exit_code":5,…}` fired at parent exit and the block closed; the child was **left running** (orphan). So: the block ends when the parent exits only if nothing else holds the pty. |
| 12 | See the secrets table below. |
| 13 | `systemd-run --user --scope -p MemoryMax=200M -- ./alloc.sh` as the block command: **the scope starts inside the block** (`Running as unit: run-r8a505547….scope`; the process is placed in `…/user@0.service/app.slice/run-*.scope`, **not** in `rex.service`). The 400 MB allocation was killed by the kernel (`Memory cgroup out of memory: Killed process … (python3)`, journal: `run-r8a….scope: Failed with result 'oom-kill'`). **Rex server survived** (same pid, RSS 57 to 60 MB). Rex reported `child_exited {"exit_code":-1,"error":"signal: terminated"}`: with systemd's default `OOMPolicy` the whole scope is stopped with SIGTERM, so **the OOM is not visible at the Rex level**. Same command with `-p OOMPolicy=continue` (what `scopedWorkerCommand` sets) plus a wrapper that propagates the child's status: `{"exit_code":137,"error":"exit status 137"}`. Server survived. A scoped worker **also died on `rex.service` restart** (row 9), so the separate cgroup does not protect it. |
| 14 | `rex block inspect --json <block>` on a live block returns only `session_id`, `block{block_id,label,creator_name,flavor,host_id,placement,window_id}` and `api{events,methods}` (the schemas). **No pid, start time, cwd or foreground process.** Those come from `rex block call -b <block> process`: `{"last_exit":null,"child":{pid,user_id,user,name,path,argv0,cwd},"foreground":{…},"home":"/root"}`. Start time is not reported anywhere; the block id is a UUIDv7 (timestamp in the id) and `process_changed` events can be timestamped by the consumer. Arguments are never returned ("Rex never returns the other arguments"). |
| 15 | Transport: two **unix sockets** only, `/run/user/0/rex/server.sock` (mode 600, dir 700, admission `peer_credentials`) and `login-server.sock` (admission `login_server`). **No TCP or UDP listener** (`ss -ltnp`, `ss -uanp` clean for the server pid). Tailscale `disabled`, pairing `off`. Auth is by peer uid. `rex api list` shows 110 methods (`scripts/s15_api_list.txt`). `server.status` and `rex whoami` give pid, instance id, start time, listeners. |
| 16 | See the metrics table. |
| 17 | See the licence section. |

### Row 12: where `abc123` showed up

Searched: `rex block inspect --json`, `rex block call process`, `rex capture`, `session.view`, all `events*.jsonl` and timestamped logs, `ps -eo args`, `/proc/<server>/environ` and `cmdline`, `journalctl --user -u rex.service`, and `grep -r` under `~/.local/state/rex`, `/run/user/0/rex`, `~/.config/rex` (absent).

| Place | A: `--env TRIAL_SECRET=abc123` | B: env file sourced and deleted by wrapper (`abc123-envfile`) |
| --- | --- | --- |
| `block inspect`, `process`, `capture`, `session.view` | 0 | 0 |
| Event files | 0 | 0 |
| Rex server `environ`, `cmdline` | 0 | 0 |
| Rex journal | 0 | 0 |
| `~/.local/state/rex/servers/<hash>/snapshot/snapshot.db-wal` | **plaintext `"env":{"TRIAL_SECRET":"abc123"}`** | 0 |
| `snapshot.db` after a clean server restart | **still present, after the block had closed** | 0 |
| Same, after a later restart | gone (0 files) | 0 |
| Worker's own `/proc/<pid>/environ` | present (expected) | present (expected; the worker needs it) |
| `ps -eo args` | one hit, the `grep` I ran (my shell maps `grep` to `ugrep`, so the search process carries the needle). Not Rex. | same |

So: `--env` writes the value into Rex's on-disk snapshot in plaintext (mode 600 files, root-owned) and keeps it after the block closes until a later checkpoint. The env-file route left nothing in Rex state. The env file path itself is in the command line (visible to `ps` and the snapshot). The file was already deleted when the worker started.

## Metrics

| Metric | Observed |
| --- | --- |
| Start latency | `rex run --json` wall 72.5 ms (row 1); failed launch returns in 66 ms. `block_created` to first `process_changed`: about 5 ms. |
| Exit latency (worker's last timestamp to consumer receipt, n=7) | 3.9 to 5.7 ms; `kill -9` to event 5.6 ms. Upper bounds. |
| Missed exits | 1 by consumer restart (row 8, not replayed), 2 by server restart/stop (rows 9, 10, workers killed, no `child_exited` delivered). 0 missed while a consumer stayed connected. |
| False running states | 3 kinds: restored block with fresh shell under the worker's label (rows 9, 10); block listed with no exit while a `setsid` child holds the pty (row 11, 15 s here, unbounded in general); preserved pane after a quick failure (row 2). |
| Duplicate records | 0 seen: restored blocks kept their ids and labels; no duplicate `child_exited` for one block. |
| Orphaned processes | 1 per detached `setsid` child (rows 11, both variants; reparented to the user systemd manager). Plain background child: 0 (hung up). |
| Server RSS idle (no sessions) | 51,608 KB, 0.0% CPU (`ps`, `scripts/idle_ps.txt`). |
| Server with 8 idle shell blocks | 63,708 KB, 20 threads, 0.20% CPU over 10 s (`/proc` ticks); `rex.service` cgroup memory 33.3 MB. |
| Server with 6 workers running (13 blocks) | 65,172 KB (peak 68,512 KB), 0.40% CPU over 10 s; cgroup 37.9 MB. |

## Licence

Installer header (`/root/rex-install/install.sh`, 137 KB): install instructions and package hosts only; no licence text. `rex version` prints version, commit, build time and api revision only. The binary has no embedded EULA text I could find. The terms are the **Rex End User License Agreement** at https://www.superlogical.com/terms (fetched 2026-12-19; "Last Updated: December 18, 2026"). Quoted:

> Superlogical grants you a limited, non-exclusive, non-sublicensable, non-transferable, revocable license, during the term of this Agreement, to download, install and operate the executable form of the Software across any of your devices, including, but not limited to, any servers, virtual machines, or containers, and to use the associated documentation for any lawful purposes, whether personal or commercial. You may make copies of the Software for backup purposes and distribute them across your devices, including through the use of private repositories or mobile device management software, provided that you reproduce on them all copyright and other proprietary notices …

> … you will not … (i) transfer, sublicense, lease, lend, rent or otherwise distribute or make available the Software to any third party for any commercial purposes or gains; … (iii) use the Software or any other Superlogical confidential information to develop, commercialize, license or sell any product, service or technology that could, directly or indirectly, compete with the Software.

Reading (not legal advice): installing Rex on the owner's own machines for commercial use is allowed; **bundling or redistributing it to third parties for commercial purposes is not**. That matches the Decision "Rex is never bundled or installed by Projects". Whether Projects driving Rex counts as a "competing product" under (iii) is a question for the owner or counsel. Packages come from `pkgs.superlogical.com/rex` (channels: snapshot, preview, stable). The Decision's "licence and redistribution terms recorded in Phase 1" is satisfied by this section.

## Go or no-go

**Go with changes.**

Go tests: rows 3 to 5 report exits with codes (0, 2, 3, signal as `-1`/`signal: killed`); no secret found through the env-file path; the memory scope starts inside a block, the worker is OOM-killed, the server survives, and an exit code is reported (137 with `OOMPolicy=continue` and a status-propagating wrapper).

Changes needed (by Decision title, since D04, D05, D06, D11 could not be mapped):

1. **Rex as a runtime adapter inside the daemon.** The event stream alone loses exits: no replay or cursor (row 8) and no event on server stop or restart (rows 9, 10). Launch workers with `--keep-open` and read `rex wait` or `process.last_exit` to recover a missed exit, and close the block afterwards. Keep the wrapper's exit file as the second source (it is what `processes.ts` already does). Reconcile on every reconnect. Do not treat rc 2 from `--wait` as Rex's own error unless stdout has no creation JSON.
2. **"Rex blocks Projects did not launch never count as workers".** The label is not enough: after a server restart a block keeps the executionId label but holds a fresh shell. Compare the recorded `rexRef` (block id) **and** the child pid from `process` (and start time) against what was launched. Rows 9 and 10 mean a Rex server restart or stop kills every worker; "the worker survives" is false here. The daemon must treat that as worker loss.
3. **"Memory caps for Rex workers".** Using the `scopedWorkerCommand` output works inside a block, but keep `OOMPolicy=continue` or Rex will report only `signal: terminated`. The scope lands in `app.slice`, not in `rex.service`, and does not save the worker from a server restart. Only the exit wrapper makes the OOM visible (137).
4. **"Secrets reach a Rex block only through an env file".** Confirmed, and now with evidence: `--env` persists plaintext in `snapshot.db(-wal)` after the block closes. Add: the env-file path appears in `ps` and the snapshot, so the file must be mode 600 and deleted before the harness starts.
5. **Creation JSON has no pid.** Record the pid with one `process` call right after creation, or from the first `process_changed` event. A detached child that keeps the pty open delays `child_exited` (row 11), so a harness wrapper must not leave background children attached to the pty.
6. **"Rex facts as runtime-only evidence".** Program status over OSC 7501 worked for `state`, `kind`, `progress`, `id`, `app` but `msg` and `title` produced nothing in my probes. Treat status as activity only, as the Decision already says.

No-go reasons: none.

## Process runtime comparison (documented, not run)

`cli/src/daemon/processes.ts` (read only): `spawnManaged` starts the worker detached in its own process group with stdout and stderr in a run log, wrapped by `managedCommandWithExitFile`, which writes the harness status to `<id>.exit` (atomic `mv`). It resolves `exited` from the daemon's own `child.once('exit')` and signals the process group on stop (SIGTERM, then SIGKILL). `scopedWorkerCommand` runs the worker in its own systemd scope, outside the daemon's cgroup, with `OOMPolicy=continue` and optional `MemoryMax`, so a daemon restart leaves the worker running. Compared with Rex: the process runtime gets a durable exit file and survives a daemon restart; Rex workers die with the Rex server and need the same exit-file wrapper to be recoverable.

## Clean up

Done: `rex kill trial` (`rex ls` is empty afterwards), all background `rex events` consumers stopped, no scratch worker or child processes left. The Rex server and `/usr/local/bin/rex` are left installed (`rex.service` and `rex.socket` active, `rex 1.0.1`).

**Not done: removing `/root/rex-trial`.** The harness refused `rm -rf /root/rex-trial` ("removes a workspace directory, requires explicit approval"), so the scratch directory is still there with the raw logs (`events*.jsonl`, `events_ts*.log`, `worker.log`, `s*.json`, `web/` with the downloaded superlogical.com pages, `skill_guide.txt`). It holds nothing secret: the fake token `abc123` only, and the env file was already deleted. The owner can remove it with `rm -rf /root/rex-trial`. Everything the report cites is copied to `/root/rex-trial-report/`.

## Appendix: trimmed events

`/root/rex-trial-report/appendix-events.txt` (60 lines: `child_exited`, `block_closed`, `program_status_*`, receipt time, scenario file). Scripts are in `/root/rex-trial-report/scripts/`.
