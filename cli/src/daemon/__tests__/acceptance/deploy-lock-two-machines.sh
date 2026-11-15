#!/bin/sh
# Row 9: a deploy from main while a deploy from claudebox holds the lock.
# The "deploy" is a harmless sleep: this tests the lock, not a deployment.
#
#   on claudebox:  deploy-lock-two-machines.sh holder
#   on main (while the holder runs, within HOLD_SECONDS):  deploy-lock-two-machines.sh waiter
#   on main again after the holder has finished:           deploy-lock-two-machines.sh after
#
# Both machines need the same Projects credentials and PROJECTS_EXECUTION_ID
# set to an open Execution (the lock records its holder).
. "$(dirname "$0")/lib.sh"
need eight76
SCOPE=${ACCEPTANCE_LOCK_SCOPE:-deploy:acceptance-suite}
HOLD_SECONDS=${HOLD_SECONDS:-180}
: "${PROJECTS_EXECUTION_ID:?set PROJECTS_EXECUTION_ID to an open Execution id}"

case "${1:-}" in
  holder)
    step "holding $SCOPE for ${HOLD_SECONDS}s on $ACCEPTANCE_HOST"
    capture holder eight76 heavy --class deploy --key acceptance-deploy --lock "$SCOPE" -- \
      sh -c "echo HOLDER-RUNNING fencing=\$PROJECTS_OPERATION_FENCING_TOKEN; sleep $HOLD_SECONDS"
    code=$?
    cat "$ACCEPTANCE_OUT/holder.out"
    [ "$code" -eq 0 ] && passed holder-ran "$(grep -o 'fencing=[0-9]*' "$ACCEPTANCE_OUT/holder.out" | head -n 1)" || failed holder-ran "exit $code"
    finish
    ;;
  waiter)
    step "second deploy on $ACCEPTANCE_HOST while the holder runs"
    capture waiter eight76 heavy --class deploy --key acceptance-deploy --lock "$SCOPE" -- sh -c 'echo SECOND-DEPLOY-RAN'
    code=$?
    cat "$ACCEPTANCE_OUT/waiter.out"
    if grep -q SECOND-DEPLOY-RAN "$ACCEPTANCE_OUT/waiter.out"; then
      failed no-double-deploy "the second deploy ran while the lock was held (exit $code)"
    elif [ "$code" -eq 75 ]; then
      passed no-double-deploy "refused with exit 75 and did not run"
    else
      failed no-double-deploy "did not run, but exit was $code, not 75"
    fi
    finish
    ;;
  after)
    step "deploy after the holder released"
    capture after eight76 heavy --class deploy --key acceptance-deploy --lock "$SCOPE" -- \
      sh -c 'echo SECOND-DEPLOY-RAN fencing=$PROJECTS_OPERATION_FENCING_TOKEN'
    code=$?
    cat "$ACCEPTANCE_OUT/after.out"
    [ "$code" -eq 0 ] && grep -q SECOND-DEPLOY-RAN "$ACCEPTANCE_OUT/after.out" && passed lock-released "$(grep -o 'fencing=[0-9]*' "$ACCEPTANCE_OUT/after.out" | head -n 1) (must be higher than the holder's)" || failed lock-released "exit $code"
    finish
    ;;
  *)
    echo "usage: $0 holder|waiter|after" >&2
    exit 2
    ;;
esac
