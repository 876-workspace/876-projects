#!/bin/sh
# Row 11: the same Claude account on both machines is one account card with
# one set of windows and two instances.
# Run on each machine, then compare the two records (and the fleet_status text).
. "$(dirname "$0")/lib.sh"
need eight76
ACCOUNT=${ACCEPTANCE_ACCOUNT:-account-2}

capture accounts eight76 accounts list || failed accounts "accounts list failed"
capture usage eight76 usage show --harness claude --account "$ACCOUNT" --model "${ACCEPTANCE_MODEL:-claude-sonnet-5-5}" || failed usage "usage show failed"
if grep -q "$ACCOUNT" "$ACCEPTANCE_OUT/accounts.out"; then passed "account-known" "$ACCOUNT on $ACCEPTANCE_HOST"; else failed "account-known" "$ACCOUNT missing from accounts list"; fi
printf '\nRecord the account reference and window lines from usage.out on both machines.\n'
manual same-account-ref "The account reference printed for $ACCOUNT is identical on both machines"
manual one-card "fleet_status (or the Fleet page) shows ONE card for $ACCOUNT, one set of windows, and two instances (worker-2 and main)"
finish
