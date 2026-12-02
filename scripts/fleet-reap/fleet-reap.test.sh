#!/usr/bin/env bash
# Self-contained tests for fleet-reap using stubbed /proc, free, eight76, and
# temporary git worktrees. Never touches real host processes, /root/wt,
# /usr/local/bin, systemd, or /var/log/fleet-reap.log.
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
reap="$script_dir/fleet-reap"

tmp_root="$(mktemp -d "${TMPDIR:-/tmp}/fleet-reap-test.XXXXXX")"
cleanup() { rm -rf "$tmp_root"; }
trap cleanup EXIT

pass=0
fail=0

assert_contains() {
  local haystack="$1" needle="$2" label="$3"
  if grep -Fq -- "$needle" <<<"$haystack"; then
    printf 'PASS: %s\n' "$label"
    pass=$((pass + 1))
  else
    printf 'FAIL: %s\n  expected substring: %s\n  actual output:\n%s\n' "$label" "$needle" "$haystack" >&2
    fail=$((fail + 1))
  fi
}

assert_not_contains() {
  local haystack="$1" needle="$2" label="$3"
  if ! grep -Fq -- "$needle" <<<"$haystack"; then
    printf 'PASS: %s\n' "$label"
    pass=$((pass + 1))
  else
    printf 'FAIL: %s\n  unexpected substring: %s\n  actual output:\n%s\n' "$label" "$needle" "$haystack" >&2
    fail=$((fail + 1))
  fi
}

assert_dir_exists() {
  local dir="$1" label="$2"
  if [[ -d "$dir" ]]; then
    printf 'PASS: %s\n' "$label"
    pass=$((pass + 1))
  else
    printf 'FAIL: %s (missing dir %s)\n' "$label" "$dir" >&2
    fail=$((fail + 1))
  fi
}

assert_dir_absent() {
  local dir="$1" label="$2"
  if [[ ! -e "$dir" ]]; then
    printf 'PASS: %s\n' "$label"
    pass=$((pass + 1))
  else
    printf 'FAIL: %s (expected %s to be removed)\n' "$label" "$dir" >&2
    fail=$((fail + 1))
  fi
}

# Helper to populate a stub /proc/<pid> entry.
# Args: proc_dir pid ppid state comm rss_mb starttime cmdline [exec_start_ms] [cwd] [env_exec_id]
make_proc() {
  local pdir="$1" pid="$2" ppid="$3" state="$4" comm="$5" rss_mb="$6"
  local starttime="$7" cmdline="$8" exec_start_ms="${9:-}" cwd="${10:-}" env_exec="${11:-}"
  local d="$pdir/$pid"
  mkdir -p "$d"
  local rss_kb=$(( rss_mb * 1024 ))
  local rss_pages=$(( rss_kb / 4 ))
  # Fields after (comm): state ppid pgrp session tty tpgid flags minflt cminflt majflt cmajflt
  # utime stime cutime cstime priority nice num_threads itrealvalue starttime vsize rss ...
  printf '%s (%s) %s %s %s %s 0 0 0 0 0 0 0 0 0 0 0 20 0 1 0 %s 0 %s 0\n' \
    "$pid" "$comm" "$state" "$ppid" "$pid" "$pid" "$starttime" "$rss_pages" > "$d/stat"
  printf 'Name:\t%s\nState:\t%s\nPid:\t%s\nPPid:\t%s\nVmRSS:\t%d kB\n' \
    "$comm" "$state" "$pid" "$ppid" "$rss_kb" > "$d/status"
  local -a cmd_parts=()
  read -r -a cmd_parts <<<"$cmdline"
  printf '%s\0' "${cmd_parts[@]}" > "$d/cmdline"
  if [[ -n "$exec_start_ms" ]]; then
    printf '%s (%s, #threads: 1)\n---\nse.exec_start : %s.000000\n' \
      "$comm" "$pid" "$exec_start_ms" > "$d/sched"
  fi
  if [[ -n "$cwd" ]]; then
    ln -s "$cwd" "$d/cwd"
  fi
  if [[ -n "$env_exec" ]]; then
    printf 'PATH=/usr/bin\0PROJECTS_EXECUTION_ID=%s\0' "$env_exec" > "$d/environ"
  fi
}

write_meminfo() {
  local pdir="$1" total_mb="$2" avail_mb="$3" swap_total_mb="$4" swap_used_mb="$5"
  local swap_free_mb=$(( swap_total_mb - swap_used_mb ))
  cat > "$pdir/meminfo" <<EOF
MemTotal:        $(( total_mb * 1024 )) kB
MemFree:         $(( avail_mb * 512 )) kB
MemAvailable:    $(( avail_mb * 1024 )) kB
SwapTotal:       $(( swap_total_mb * 1024 )) kB
SwapFree:        $(( swap_free_mb * 1024 )) kB
EOF
}

make_fake_eight76() {
  local path="$1" json="$2" exit_code="${3:-0}"
  cat > "$path" <<EOF
#!/usr/bin/env bash
if [[ "\${1:-}" == "children" ]]; then
  printf '%s\n' '$json'
  exit $exit_code
fi
exit 1
EOF
  chmod +x "$path"
}

run_reap() {
  local pdir="$1" logf="$2" e76="$3" wtdir="$4"
  shift 4
  REAP_PROC_ROOT="$pdir" \
  REAP_LOG="$logf" \
  REAP_EIGHT76_BIN="$e76" \
  REAP_WORKTREE_ROOT="$wtdir" \
  REAP_HOSTNAME="test-host" \
  REAP_TMUX_BIN="" \
  REAP_PS_BIN="" \
  REAP_DF_BIN="" \
    "$reap" "$@"
}

# ===========================================================================
# Test 1: Memory pressure (low MemAvailable via /proc/meminfo) + top 5 RSS trees
# ===========================================================================
t1="$tmp_root/t1"
mkdir -p "$t1/proc" "$t1/wt"
printf '20000.00 20000.00\n' > "$t1/proc/uptime"
# 8192 MB total -> 15% default = 1228 MB. Avail = 700 MB -> trips warning.
write_meminfo "$t1/proc" 8192 700 4096 512

# Supervisors should not absorb independent workers.
make_proc "$t1/proc" 10 1 S node 120 100 "node /root/projects/876-projects/cli/dist/daemon.js"
# Tree #1: claude (300MB) + vitest child (500MB) + worker grandchild (400MB) = 1200MB
make_proc "$t1/proc" 100 10 S claude 300 500 "claude -p fix-things"
make_proc "$t1/proc" 101 100 S node 500 600 "node /app/node_modules/.bin/vitest run"
make_proc "$t1/proc" 102 101 S node 400 700 "node vitest worker"
# Tree #2: tsc (900MB) under sshd -> bash (supervisor shell should be skipped)
make_proc "$t1/proc" 20 1 S sshd 5 100 "sshd: root@pts/0"
make_proc "$t1/proc" 21 20 S bash 4 100 "bash"
make_proc "$t1/proc" 200 21 S node 900 800 "node /app/node_modules/typescript/bin/tsc --noEmit"
# Tree #3: agy (600MB) + mcp (200MB) = 800MB
make_proc "$t1/proc" 300 10 S agy.real 600 500 "/root/.local/bin/agy.real --print task"
make_proc "$t1/proc" 301 300 S node 200 550 "node /root/projects/876-projects/mcp/dist/index.js"
# Tree #4: standalone vitest (450MB)
make_proc "$t1/proc" 400 1 S node 450 900 "node vitest --run"
# Tree #5: codex (250MB)
make_proc "$t1/proc" 500 10 S codex 250 950 "codex exec work"
# Tree #6 (below top 5): tiny helper (30MB)
make_proc "$t1/proc" 600 1 S python3 30 960 "python3 tiny-helper.py"

out1_report="$(run_reap "$t1/proc" "$t1/reap.log" "" "$t1/wt")"
assert_contains "$out1_report" "WARN memory pressure (low MemAvailable): MemAvailable 700MB/8192MB (min 1228MB)" "t1 report warns on low MemAvailable (default 15%)"
assert_contains "$out1_report" "top RSS #1: pid 100 1200MB (3 procs, claude/vitest)" "t1 ranks aggregated claude+vitest tree #1"
assert_not_contains "$out1_report" "claude/vitest/vitest" "t1 deduplicates repeated workload tags in tree"
assert_contains "$out1_report" "top RSS #2: pid 200 900MB (1 proc, tsc)" "t1 ranks tsc tree #2 (skipping sshd/bash)"
assert_contains "$out1_report" "top RSS #3: pid 300 800MB (2 procs, agy)" "t1 ranks agy+mcp tree #3"
assert_contains "$out1_report" "top RSS #4: pid 400 450MB (1 proc, vitest)" "t1 ranks standalone vitest #4"
assert_contains "$out1_report" "top RSS #5: pid 500 250MB (1 proc, codex)" "t1 ranks codex #5"
assert_not_contains "$out1_report" "tiny-helper.py" "t1 excludes 6th smallest tree"
assert_not_contains "$out1_report" "STOP " "t1 report mode does not stop anything"
assert_contains "$(cat "$t1/reap.log")" "test-host WARN memory pressure" "t1 appends to REAP_LOG with hostname"

out1_kill="$(run_reap "$t1/proc" "$t1/reap-kill.log" "" "$t1/wt" --kill)"
assert_contains "$out1_kill" "WARN memory pressure (low MemAvailable)" "t1 --kill still reports memory pressure"
assert_not_contains "$out1_kill" "STOP " "t1 --kill never kills for memory"

# ===========================================================================
# Test 2: Swap pressure via stubbed REAP_FREE_BIN + healthy memory silence
# ===========================================================================
t2="$tmp_root/t2"
mkdir -p "$t2/proc" "$t2/wt"
printf '20000.00 20000.00\n' > "$t2/proc/uptime"
make_proc "$t2/proc" 700 1 S node 350 900 "node vitest run"

cat > "$t2/fake-free-high-swap" <<'EOF'
#!/usr/bin/env bash
cat <<'OUT'
               total        used        free      shared  buff/cache   available
Mem:            4000        1500        1000          20        1500        2000
Swap:           4000        3400         600
OUT
EOF
chmod +x "$t2/fake-free-high-swap"

out2_swap="$(REAP_FREE_BIN="$t2/fake-free-high-swap" run_reap "$t2/proc" "$t2/swap.log" "" "$t2/wt" --kill)"
assert_contains "$out2_swap" "WARN memory pressure (high swap): MemAvailable 2000MB/4000MB (min 600MB), swap 3400MB/4000MB (85%, limit 80%)" "t2 warns when swap > 80% via stubbed free"
assert_contains "$out2_swap" "top RSS #1: pid 700 350MB" "t2 lists top RSS tree on swap warning"
assert_not_contains "$out2_swap" "STOP " "t2 --kill never kills for swap"

cat > "$t2/fake-free-ok" <<'EOF'
#!/usr/bin/env bash
cat <<'OUT'
               total        used        free      shared  buff/cache   available
Mem:            4000        1000        2000          20        1000        2500
Swap:           4000        1000        3000
OUT
EOF
chmod +x "$t2/fake-free-ok"

out2_ok="$(REAP_FREE_BIN="$t2/fake-free-ok" run_reap "$t2/proc" "$t2/ok.log" "" "$t2/wt")"
assert_not_contains "$out2_ok" "memory pressure" "t2 stays quiet when MemAvailable and swap are healthy"

out2_custom="$(REAP_FREE_BIN="$t2/fake-free-ok" REAP_MEM_MB=3000 run_reap "$t2/proc" "$t2/custom.log" "" "$t2/wt")"
assert_contains "$out2_custom" "WARN memory pressure (low MemAvailable): MemAvailable 2500MB/4000MB (min 3000MB)" "t2 respects explicit REAP_MEM_MB override"

# ===========================================================================
# Test 3: Worker worktrees (report vs --kill; clean merged/pushed vs dirty/unpushed vs active)
# ===========================================================================
t3="$tmp_root/t3"
mkdir -p "$t3/proc" "$t3/wt"
printf '20000.00 20000.00\n' > "$t3/proc/uptime"
write_meminfo "$t3/proc" 8192 6000 4096 100

git init --bare -q "$t3/origin.git"
git init -q -b main "$t3/repo"
git -C "$t3/repo" config user.email "test@example.com"
git -C "$t3/repo" config user.name "Test"
printf 'base\n' > "$t3/repo/README.md"
git -C "$t3/repo" add README.md
git -C "$t3/repo" commit -q -m "initial"
git -C "$t3/repo" remote add origin "$t3/origin.git"
git -C "$t3/repo" push -q -u origin main

# 3a. Clean + merged worktree (ended via eight76 children)
git -C "$t3/repo" worktree add -q -b feat-merged "$t3/wt/wt-clean-merged" main
printf 'merged\n' > "$t3/wt/wt-clean-merged/merged.txt"
git -C "$t3/wt/wt-clean-merged" add merged.txt
git -C "$t3/wt/wt-clean-merged" commit -q -m "merged work"
git -C "$t3/repo" merge -q --no-edit feat-merged

# 3b. Clean + pushed worktree (not in eight76 -> fallback to /proc cwd check)
git -C "$t3/repo" worktree add -q -b feat-pushed "$t3/wt/wt-clean-pushed" main
printf 'pushed\n' > "$t3/wt/wt-clean-pushed/pushed.txt"
git -C "$t3/wt/wt-clean-pushed" add pushed.txt
git -C "$t3/wt/wt-clean-pushed" commit -q -m "pushed work"
git -C "$t3/wt/wt-clean-pushed" push -q -u origin feat-pushed

# 3c. Dirty worktree (uncommitted change on merged branch -> MUST NEVER BE REMOVED)
git -C "$t3/repo" worktree add -q -b feat-dirty "$t3/wt/wt-dirty-uncommitted" main
printf 'unsaved work\n' > "$t3/wt/wt-dirty-uncommitted/wip.txt"

# 3d. Unpushed/unmerged commit worktree (clean status, local commit only -> MUST NEVER BE REMOVED)
git -C "$t3/repo" worktree add -q -b feat-unpushed "$t3/wt/wt-dirty-unpushed" main
printf 'local only\n' > "$t3/wt/wt-dirty-unpushed/local.txt"
git -C "$t3/wt/wt-dirty-unpushed" add local.txt
git -C "$t3/wt/wt-dirty-unpushed" commit -q -m "unpushed commit"

# 3e. Active worktree matched by eight76 children (running in a subdirectory!)
git -C "$t3/repo" worktree add -q -b feat-active-e76 "$t3/wt/wt-active-e76" main
mkdir -p "$t3/wt/wt-active-e76/sub/dir"

# 3f. Active worktree matched via /proc/<pid>/cwd fallback (not in eight76)
git -C "$t3/repo" worktree add -q -b feat-active-proc "$t3/wt/wt-active-proc" main
mkdir -p "$t3/wt/wt-active-proc/pkg"
make_proc "$t3/proc" 801 1 S claude 100 500 "claude -p active" "" "$t3/wt/wt-active-proc/pkg" "agex_active_proc"
make_proc "$t3/proc" 802 1 S agy.real 100 500 "agy.real --print active" "" "$t3/wt/wt-active-e76/sub/dir" "agex_active_e76"

git -C "$t3/repo" worktree add -q -b feat-orchestrator "$t3/wt/wt-orchestrator" main
git -C "$t3/wt/wt-orchestrator" push -q -u origin feat-orchestrator

e76_t3_json="[{\"executionId\":\"agex_done\",\"status\":\"exited\",\"cwd\":\"$t3/wt/wt-clean-merged\",\"machine\":\"test-host\"},{\"executionId\":\"agex_pushed\",\"status\":\"exited\",\"cwd\":\"$t3/wt/wt-clean-pushed\",\"machine\":\"test-host\"},{\"executionId\":\"agex_dirty\",\"status\":\"exited\",\"cwd\":\"$t3/wt/wt-dirty-uncommitted\",\"machine\":\"test-host\"},{\"executionId\":\"agex_unpushed\",\"status\":\"exited\",\"cwd\":\"$t3/wt/wt-dirty-unpushed\",\"machine\":\"test-host\"},{\"executionId\":\"agex_procdone\",\"status\":\"exited\",\"cwd\":\"$t3/wt/wt-active-proc\",\"machine\":\"test-host\"},{\"executionId\":\"agex_active_e76\",\"status\":\"running\",\"pid\":802,\"cwd\":\"$t3/wt/wt-active-e76/sub/dir\",\"machine\":\"test-host\"}]"
make_fake_eight76 "$t3/fake-eight76" "$e76_t3_json" 0

out3_report="$(run_reap "$t3/proc" "$t3/report.log" "$t3/fake-eight76" "$t3/wt")"
assert_contains "$out3_report" "WOULD STOP worktree $t3/wt/wt-clean-merged (ended worker, clean, branch feat-merged)" "t3 report marks clean merged worktree"
assert_contains "$out3_report" "WOULD STOP worktree $t3/wt/wt-clean-pushed (ended worker, clean, branch feat-pushed)" "t3 report marks clean pushed worktree"
assert_contains "$out3_report" "WARN dirty worktree $t3/wt/wt-dirty-uncommitted (ended worker, uncommitted changes, not removed)" "t3 report warns on uncommitted worktree"
assert_contains "$out3_report" "WARN dirty worktree $t3/wt/wt-dirty-unpushed (ended worker, branch feat-unpushed not pushed or merged, not removed)" "t3 report warns on unpushed worktree"
assert_not_contains "$out3_report" "wt-active-e76" "t3 report skips active eight76 worktree"
assert_not_contains "$out3_report" "wt-active-proc" "t3 report skips active /proc cwd worktree"
assert_contains "$out3_report" "NOTE worktree $t3/wt/wt-orchestrator has no known 876 worker (not removed)" "t3 report leaves a worktree no 876 worker used"
assert_dir_exists "$t3/wt/wt-clean-merged" "t3 report does not delete clean merged worktree"
assert_dir_exists "$t3/wt/wt-clean-pushed" "t3 report does not delete clean pushed worktree"

out3_kill="$(run_reap "$t3/proc" "$t3/kill.log" "$t3/fake-eight76" "$t3/wt" --kill)"
assert_contains "$out3_kill" "STOP worktree $t3/wt/wt-clean-merged" "t3 --kill removes clean merged worktree"
assert_contains "$out3_kill" "STOP worktree $t3/wt/wt-clean-pushed" "t3 --kill removes clean pushed worktree"
assert_contains "$out3_kill" "WARN dirty worktree $t3/wt/wt-dirty-uncommitted" "t3 --kill still warns on dirty worktree"
assert_contains "$out3_kill" "WARN dirty worktree $t3/wt/wt-dirty-unpushed" "t3 --kill still warns on unpushed worktree"
assert_dir_absent "$t3/wt/wt-clean-merged" "t3 --kill actually removed clean merged worktree dir"
assert_dir_absent "$t3/wt/wt-clean-pushed" "t3 --kill actually removed clean pushed worktree dir"
assert_dir_exists "$t3/wt/wt-dirty-uncommitted" "t3 --kill NEVER deletes uncommitted dirty worktree"
assert_dir_exists "$t3/wt/wt-dirty-unpushed" "t3 --kill NEVER deletes unpushed worktree"
assert_dir_exists "$t3/wt/wt-active-e76" "t3 --kill keeps active eight76 worktree"
assert_dir_exists "$t3/wt/wt-active-proc" "t3 --kill keeps active /proc cwd worktree"
assert_dir_exists "$t3/wt/wt-orchestrator" "t3 --kill never removes a worktree no 876 worker used"

# ===========================================================================
# Test 4: Stopped process trees (state T > REAP_STOPPED_MINUTES; never resumed/killed)
# ===========================================================================
t4="$tmp_root/t4"
mkdir -p "$t4/proc" "$t4/wt"
# uptime = 20000s
printf '20000.00 20000.00\n' > "$t4/proc/uptime"
write_meminfo "$t4/proc" 8192 6000 4096 100

# Stopped tree A: parent 901 + child 902 both state T, exec_start 14000s -> stopped 6000s (100m > 60m)
make_proc "$t4/proc" 901 1 T claude 200 100000 "claude -p frozen-worker" "14000000"
make_proc "$t4/proc" 902 901 T node 150 100500 "node vitest frozen" "14000000"
# Stopped proc B: state T, exec_start 19100s -> stopped 900s (15m <= 60m) -> ignored by default
make_proc "$t4/proc" 910 1 T vitest 100 1900000 "vitest recently-stopped" "19100000"
# Stopped proc C (no sched file): state T, starttime 12000s ago -> 12000s (200m > 60m)
make_proc "$t4/proc" 920 1 T tsc 180 800000 "tsc --watch" ""
# Sleeping proc D: state S, old -> ignored
make_proc "$t4/proc" 930 1 S node 100 10000 "node healthy-sleeping"

out4_report="$(run_reap "$t4/proc" "$t4/report.log" "" "$t4/wt")"
assert_contains "$out4_report" "WARN stopped process tree pid 901 (state T for 100m, 2 procs, 350MB, not resumed/killed): claude -p frozen-worker" "t4 reports grouped stopped tree > 60m"
assert_contains "$out4_report" "WARN stopped process tree pid 920 (state T for 200m, 1 proc, 180MB, not resumed/killed): tsc --watch" "t4 reports stopped proc without sched via stat starttime"
assert_not_contains "$out4_report" "recently-stopped" "t4 ignores stopped proc under 60m threshold"
assert_not_contains "$out4_report" "healthy-sleeping" "t4 ignores non-T processes"
assert_not_contains "$out4_report" "STOP " "t4 report never kills or resumes stopped processes"

out4_kill="$(run_reap "$t4/proc" "$t4/kill.log" "" "$t4/wt" --kill)"
assert_contains "$out4_kill" "WARN stopped process tree pid 901" "t4 --kill still reports stopped tree"
assert_not_contains "$out4_kill" "STOP " "t4 --kill never kills or resumes stopped processes"

out4_short="$(REAP_STOPPED_MINUTES=10 run_reap "$t4/proc" "$t4/short.log" "" "$t4/wt")"
assert_contains "$out4_short" "WARN stopped process tree pid 910 (state T for 15m" "t4 respects REAP_STOPPED_MINUTES override"

# ===========================================================================
# Test 5: Ghost 876 executions (connected/running on this host with no live process)
# ===========================================================================
t5="$tmp_root/t5"
mkdir -p "$t5/proc" "$t5/wt"
printf '20000.00 20000.00\n' > "$t5/proc/uptime"
write_meminfo "$t5/proc" 8192 6000 4096 100

make_proc "$t5/proc" 1001 1 S claude 120 1000 "claude -p live-by-pid"
make_proc "$t5/proc" 1002 1 S agy.real 120 1000 "agy.real --print live-by-env" "" "" "agex_live_env"
make_proc "$t5/proc" 1003 1 Z claude 0 1000 "claude -p zombie"

e76_t5_json='[
  {"executionId":"agex_ghost_deadpid","status":"running","pid":99999,"cwd":"/root/wt/old","machine":"test-host"},
  {"executionId":"agex_ghost_nopid","status":"connected","machine":"test-host"},
  {"executionId":"agex_ghost_zombie","status":"running","pid":1003,"machine":"test-host"},
  {"executionId":"agex_live_pid","status":"running","pid":1001,"machine":"test-host"},
  {"executionId":"agex_live_env","status":"connected","machine":"test-host"},
  {"executionId":"agex_other_machine","status":"running","pid":88888,"machine":"worker-2"},
  {"executionId":"agex_exited","status":"exited","pid":77777,"machine":"test-host"}
]'
make_fake_eight76 "$t5/fake-eight76" "$e76_t5_json" 0

out5_report="$(run_reap "$t5/proc" "$t5/report.log" "$t5/fake-eight76" "$t5/wt")"
assert_contains "$out5_report" "WARN ghost 876 execution agex_ghost_deadpid (status running, machine test-host, pid 99999, cwd /root/wt/old): no live process" "t5 reports ghost execution with dead pid"
assert_contains "$out5_report" "WARN ghost 876 execution agex_ghost_nopid (status connected, machine test-host): no live process" "t5 reports ghost connected execution with no matching process"
assert_contains "$out5_report" "WARN ghost 876 execution agex_ghost_zombie (status running, machine test-host, pid 1003): no live process" "t5 treats zombie pid as not live"
assert_not_contains "$out5_report" "agex_live_pid" "t5 ignores running execution with live pid"
assert_not_contains "$out5_report" "agex_live_env" "t5 ignores connected execution matched via PROJECTS_EXECUTION_ID env"
assert_not_contains "$out5_report" "agex_other_machine" "t5 ignores executions belonging to another machine"
assert_not_contains "$out5_report" "agex_exited" "t5 ignores already-exited executions"

out5_kill="$(run_reap "$t5/proc" "$t5/kill.log" "$t5/fake-eight76" "$t5/wt" --kill)"
assert_contains "$out5_kill" "WARN ghost 876 execution agex_ghost_deadpid" "t5 --kill still reports ghost executions"
assert_not_contains "$out5_kill" "STOP " "t5 --kill only reports ghost executions"

# ===========================================================================
# Test 6: Graceful degradation when eight76 exits non-zero (e.g. no session)
# ===========================================================================
t6="$tmp_root/t6"
mkdir -p "$t6/proc" "$t6/wt"
printf '20000.00 20000.00\n' > "$t6/proc/uptime"
write_meminfo "$t6/proc" 8192 6000 4096 100
make_fake_eight76 "$t6/fake-eight76-err" "No current session: pass --parent <executionId>." 2

out6="$(run_reap "$t6/proc" "$t6/err.log" "$t6/fake-eight76-err" "$t6/wt")"
assert_not_contains "$out6" "WARN " "t6 gracefully ignores non-zero eight76 exit"

# ===========================================================================
# Test 7: /tmp usage report and stale Vitest folder cleanup
# ===========================================================================
t7="$tmp_root/t7"
mkdir -p "$t7/proc" "$t7/wt" "$t7/tmp/vitest-stale" "$t7/tmp/vitest-open" "$t7/tmp/vitest-fresh" "$t7/tmp/other"
printf '20000.00 20000.00\n' > "$t7/proc/uptime"
write_meminfo "$t7/proc" 8192 6000 4096 100
printf 'x' > "$t7/tmp/vitest-stale/f"
touch -d '3 hours ago' "$t7/tmp/vitest-stale" "$t7/tmp/vitest-open" "$t7/tmp/other"
mkdir -p "$t7/proc/500/fd"
ln -s "$t7/tmp/vitest-open/cache.json" "$t7/proc/500/fd/3"
cat > "$t7/fake-df" <<'EOF2'
#!/usr/bin/env bash
if [[ "$*" == *"/tmp"* || "$*" == *"t7/tmp"* ]]; then printf 'Use%%\n 99%%\n'; else printf 'Use%%\n 10%%\n'; fi
EOF2
chmod +x "$t7/fake-df"
run_tmp() {
  REAP_PROC_ROOT="$t7/proc" REAP_LOG="$t7/log" REAP_EIGHT76_BIN="" REAP_WORKTREE_ROOT="$t7/wt"   REAP_HOSTNAME="test-host" REAP_TMUX_BIN="" REAP_PS_BIN="" REAP_DF_BIN="$t7/fake-df"   REAP_TMP_DIR="$t7/tmp" "$reap" "$@"
}
out7="$(run_tmp)"
assert_contains "$out7" "WARN $t7/tmp at 99% (limit 80%)" "t7 reports full /tmp"
assert_contains "$out7" "WOULD REMOVE stale Vitest folder $t7/tmp/vitest-stale" "t7 report mode names stale folder"
assert_dir_exists "$t7/tmp/vitest-stale" "t7 report mode removes nothing"
out7k="$(run_tmp --kill)"
assert_dir_absent "$t7/tmp/vitest-stale" "t7 --kill removes stale Vitest folder"
assert_dir_exists "$t7/tmp/vitest-open" "t7 keeps Vitest folder a process has open"
assert_dir_exists "$t7/tmp/vitest-fresh" "t7 keeps fresh Vitest folder"
assert_dir_exists "$t7/tmp/other" "t7 keeps non-Vitest folders"
assert_contains "$out7k" "$t7/tmp/vitest-open is open by a process" "t7 reports open folder kept"

# ===========================================================================
# Test 8: Orphaned agy --hub detection (and ignoring active hubs)
# ===========================================================================
t8="$tmp_root/t8"
mkdir -p "$t8/proc" "$t8/wt/wt-dead" "$t8/wt/wt-live" "$t8/wt/wt-reused"
printf '20000.00 20000.00\n' > "$t8/proc/uptime"
write_meminfo "$t8/proc" 8192 6000 4096 100
make_proc "$t8/proc" 1 0 S systemd 10 1 "/sbin/init"
# Orphaned hub from a finished agy worker (ppid 1, dead exec id, MCP child under it: 90 + 180 = 270MB)
make_proc "$t8/proc" 2100 1 S agy.real 90 100 "/root/.local/bin/agy.real --hub" "" "$t8/wt/wt-dead" "agex_finished_1"
make_proc "$t8/proc" 2101 2100 S node 180 105 "node /root/projects/876-projects/mcp/dist/index.js" "" "$t8/wt/wt-dead" "agex_finished_1"
# Active hub matched by live agy worker in the same cwd (must NOT be reported)
make_proc "$t8/proc" 2200 1 S agy.real 200 200 "/root/.local/bin/agy.real --print active" "" "$t8/wt/wt-live" "agex_live_1"
make_proc "$t8/proc" 2201 1 S agy.real 80 201 "/root/.local/bin/agy.real --hub" "" "$t8/wt/wt-live" "agex_live_1"
# Orphaned hub whose old exec id is gone even though a different agy worker now runs in the same cwd
make_proc "$t8/proc" 2300 1 S agy.real 150 300 "/root/.local/bin/agy.real --print newer" "" "$t8/wt/wt-reused" "agex_newer"
make_proc "$t8/proc" 2301 1 S agy.real 70 150 "/root/.local/bin/agy.real --hub" "" "$t8/wt/wt-reused" "agex_older_gone"

out8="$(run_reap "$t8/proc" "$t8/hub.log" "" "$t8/wt")"
assert_contains "$out8" "WARN orphaned agy --hub pid 2100 (270MB, 1 child proc, 1 MCP, cwd $t8/wt/wt-dead, exec agex_finished_1)" "t8 reports orphaned agy --hub with tree RSS and MCP count"
assert_contains "$out8" "WARN orphaned agy --hub pid 2301 (70MB, 0 child procs, cwd $t8/wt/wt-reused, exec agex_older_gone)" "t8 reports orphaned agy --hub whose execution ended even when cwd is reused"
assert_not_contains "$out8" "pid 2201" "t8 does not report active agy --hub"

printf '\nSummary: %d passed, %d failed\n' "$pass" "$fail"
(( fail == 0 ))
