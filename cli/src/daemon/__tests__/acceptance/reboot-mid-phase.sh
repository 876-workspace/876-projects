#!/bin/sh
# Row 3: the machine reboots mid-phase. The binding must become `lost` with the
# reason, and nothing may be reported as done.
#
#   reboot-mid-phase.sh pre    start a real worker bound to an Execution, note its id
#   (reboot the machine yourself: sudo reboot)
#   reboot-mid-phase.sh post   after the daemon is back, read what 876 says about it
#
# `pre` starts one real harness through `eight76 run`. Choose the cheapest
# route: ACCEPTANCE_HARNESS=<harness> ACCEPTANCE_MODEL=<model> (see eight76 accounts list).
. "$(dirname "$0")/lib.sh"
need eight76
STATE=${ACCEPTANCE_STATE:-"$HOME/.876-acceptance-reboot"}

case "${1:-}" in
  pre)
    : "${ACCEPTANCE_HARNESS:?set ACCEPTANCE_HARNESS to a harness name}"
    : "${ACCEPTANCE_MODEL:?set ACCEPTANCE_MODEL to a model name}"
    capture daemon-before eight76 daemon status
    # The worker waits; it never finishes before the reboot.
    eight76 run --harness "$ACCEPTANCE_HARNESS" --model "$ACCEPTANCE_MODEL" --name acceptance-reboot --max-runtime 3600000 --json -- \
      "Run the shell command 'sleep 1500' and wait for it. Do nothing else." >"$ACCEPTANCE_OUT/run.json" 2>&1 &
    sleep 20
    capture children-before eight76 children --json
    id=$(sed -n 's/.*"executionId"[: ]*"\([^"]*\)".*/\1/p' "$ACCEPTANCE_OUT/run.json" "$ACCEPTANCE_OUT/children-before.out" | head -n 1)
    [ -n "$id" ] || { failed execution-started "no execution id in $ACCEPTANCE_OUT/run.json"; finish; exit 1; }
    printf '%s\n' "$id" >"$STATE"
    passed execution-started "$id"
    printf '\nNow reboot this machine, wait for the daemon, then run: %s post\n' "$0"
    finish
    ;;
  post)
    id=$(cat "$STATE" 2>/dev/null) || { echo "run pre first" >&2; exit 2; }
    capture daemon-after eight76 daemon status
    capture wait-after eight76 wait "$id" --timeout 180000 --json
    if grep -q '"lost"' "$ACCEPTANCE_OUT/wait-after.out"; then passed binding-lost "$id"; else failed binding-lost "no lost status for $id"; fi
    if grep -Eq '"(endReason|endDetail)"[^,}]*(daemon was not running|machine|reboot|lost)' "$ACCEPTANCE_OUT/wait-after.out"; then passed reason-recorded "end reason names the loss"; else failed reason-recorded "no loss reason in the end record"; fi
    if grep -Eq '"(completed|success)"' "$ACCEPTANCE_OUT/wait-after.out"; then failed not-reported-done "the end record says completed"; else passed not-reported-done "no completed result"; fi
    manual ui-shows-lost "The Execution $id shows as lost with its reason in 876, and no report marks it done"
    finish
    ;;
  *)
    echo "usage: $0 pre|post" >&2
    exit 2
    ;;
esac
