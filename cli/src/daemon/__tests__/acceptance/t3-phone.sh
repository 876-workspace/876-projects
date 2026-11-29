#!/bin/sh
# Row 1: T3 on the phone, thread on worker-2 using account-2.
# Run on each machine (worker-2 and main) before opening T3 on the phone.
# What it checks: this machine is linked to T3 and knows the accounts the phone
# will list. The phone steps are manual and recorded as such.
. "$(dirname "$0")/lib.sh"
need eight76

step "T3 environment and linked accounts on $ACCEPTANCE_HOST"
if command -v t3 >/dev/null 2>&1; then
  capture t3-status t3 status || failed t3-status "t3 status failed"
  if capture t3-environments t3 environment list && grep -q . "$ACCEPTANCE_OUT/t3-environments.out"; then
    manual t3-linked "The successful t3 environment list output names this machine's linked environment"
  else
    failed t3-linked "t3 environment list failed or returned no output"
  fi
else
  failed t3-installed "t3 is not on PATH on this machine"
fi

capture accounts eight76 accounts list || failed accounts "accounts list failed"
capture profiles eight76 profiles list || failed profiles "profiles list failed"
for account in ${ACCEPTANCE_ACCOUNTS:-account-2 agy2 agy3}; do
  if grep -q "$account" "$ACCEPTANCE_OUT/accounts.out" "$ACCEPTANCE_OUT/profiles.out"; then
    passed "account-$account" "known to this machine"
  else
    failed "account-$account" "not in eight76 accounts list or profiles list"
  fi
done

step "On the phone (T3)"
manual phone-lists-accounts "T3 on the phone lists account-2 and agy2/agy3 for this machine"
manual phone-thread "Start a thread on worker-2 using account-2 and see it in the 876 live view (Agents page), with this machine's name"
finish
