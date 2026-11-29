#!/bin/sh
# Row 14: a terminal-only Community machine (no T3). Machines, supervision,
# queue, cleanup and quotas all work. Run on a machine where `t3` is not installed.
. "$(dirname "$0")/lib.sh"
need eight76
if command -v t3 >/dev/null 2>&1; then
  printf 't3 is installed here (%s); use a machine without it.\n' "$(command -v t3)" >&2
  exit 2
fi
passed no-t3 "t3 is not on PATH"

capture daemon eight76 daemon status && passed daemon-running "daemon answers" || failed daemon-running "eight76 daemon status failed"
capture queue eight76 heavy --check
code=$?
{ [ "$code" -eq 0 ] || [ "$code" -eq 75 ]; } && passed queue "heavy --check answered (exit $code)" || failed queue "heavy --check exit $code"
capture queued-run eight76 heavy --class check --key acceptance-no-t3 -- sh -c 'echo queue-ran' && grep -q queue-ran "$ACCEPTANCE_OUT/queued-run.out" && passed queue-runs "a queued command ran" || failed queue-runs "the queued command did not run"
capture children eight76 children --json && passed supervision "children read from the daemon" || failed supervision "eight76 children failed"
capture cleanup eight76 fleet cleanup && passed cleanup "cleanup pass ran" || failed cleanup "eight76 fleet cleanup failed"
capture accounts eight76 accounts list && passed accounts "accounts list works" || failed accounts "eight76 accounts list failed"
capture usage eight76 usage show --harness "${ACCEPTANCE_HARNESS:-claude}" --account "${ACCEPTANCE_ACCOUNT:-claude}" --model "${ACCEPTANCE_MODEL:-claude-sonnet-5-5}" && passed quotas "usage readings work" || failed quotas "eight76 usage show failed"
manual machine-listed "This machine appears in fleet_status with its capacity, queue and accounts"
finish
