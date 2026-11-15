#!/bin/sh
# Shared helpers for the acceptance runbooks. Source it; do not run it.
#
# Every runbook writes what it saw to $ACCEPTANCE_OUT (default:
# ./acceptance-record/<host>-<utc time>). Nothing here changes a result to
# make it pass: a check is PASS only when its command said so, and a step a
# person has to look at stays NOT-RECORDED until they answer it.

ACCEPTANCE_HOST=$(hostname)
ACCEPTANCE_OUT=${ACCEPTANCE_OUT:-"./acceptance-record/${ACCEPTANCE_HOST}-$(date -u +%Y%m%dT%H%M%SZ)"}
mkdir -p "$ACCEPTANCE_OUT"
ACCEPTANCE_RESULTS="$ACCEPTANCE_OUT/results.tsv"

step() { printf '\n== %s\n' "$*"; }

# capture <name> <command...>: run it, keep its output in <name>.out, return its exit code.
capture() {
  name=$1
  shift
  "$@" >"$ACCEPTANCE_OUT/$name.out" 2>&1
  code=$?
  printf '%s\texit=%s\t%s\n' "$name" "$code" "$*" >>"$ACCEPTANCE_OUT/commands.tsv"
  return "$code"
}

passed() { printf 'PASS\t%s\t%s\n' "$1" "${2:-}" | tee -a "$ACCEPTANCE_RESULTS"; }
failed() { printf 'FAIL\t%s\t%s\n' "$1" "${2:-}" | tee -a "$ACCEPTANCE_RESULTS"; ACCEPTANCE_FAILED=1; }

# manual <name> <what to look at>: a person answers y or n. Without a terminal the
# step is recorded as NOT-RECORDED, never as a pass.
manual() {
  name=$1
  question=$2
  if [ -t 0 ]; then
    printf '\n[manual] %s\n  %s\n  Did you observe this? [y/n] ' "$name" "$question"
    read -r answer
    case "$answer" in
      y | Y) passed "$name" "observed by $(id -un)" ;;
      *) failed "$name" "not observed: $question" ;;
    esac
  else
    printf 'NOT-RECORDED\t%s\t%s\n' "$name" "$question" | tee -a "$ACCEPTANCE_RESULTS"
    ACCEPTANCE_INCOMPLETE=1
  fi
}

need() {
  command -v "$1" >/dev/null 2>&1 || {
    printf 'missing required command: %s\n' "$1" >&2
    exit 2
  }
}

finish() {
  printf '\nRecord: %s\n' "$ACCEPTANCE_OUT"
  [ -z "${ACCEPTANCE_FAILED:-}" ] || return 1
  [ -z "${ACCEPTANCE_INCOMPLETE:-}" ] || return 2
}
