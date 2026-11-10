#!/usr/bin/env bash
# Watches plans/preferences-and-planning-records/reports for phase reports and the working tree
# for silent worker exits. Exits after printing the first actionable event so
# the orchestrator is woken exactly once per event; state persists across runs.
#
#   report-watch.sh watch           wait for REPORT READY or IDLE, print it, exit
#   report-watch.sh ack <report>    mark a report's current content as reviewed
#   report-watch.sh review-start    ignore tree changes (orchestrator is editing)
#   report-watch.sh review-end      resume watching from the current tree state
set -u
repo=${REPO_DIR:-/root/projects/876-projects}
dir=${REPORTS_DIR:-$repo/plans/preferences-and-planning-records/reports}
state=${STATE_DIR:-${XDG_STATE_HOME:-$HOME/.local/state}/preferences-planning-report-watch}
idle_after=${IDLE_AFTER:-1200}   # 20 min without tree changes after activity
settle=${SETTLE:-120}            # report + tree quiet this long before review
poll=${POLL:-15}
mkdir -p "$state"

now() { date +%s; }
ts() { date -u +%H:%M:%SZ; }
hash_of() { sha1sum "$1" | cut -c1-40; }
tree_sig() {
  (cd "$repo" && {
    git status --porcelain=v1 -uall -- . ':(exclude)plans/preferences-and-planning-records/reports' 2>/dev/null
    git diff --stat -- . ':(exclude)plans/preferences-and-planning-records/reports' 2>/dev/null
  } | sha1sum | cut -c1-40)
}
load() {
  active=0 last_change=$(now) idle_alerted=0 sig=$(tree_sig) pending="" pending_at=0
  [ -f "$state/vars" ] && . "$state/vars"
}
save() {
  printf 'active=%q\nlast_change=%q\nidle_alerted=%q\nsig=%q\npending=%q\npending_at=%q\n' \
    "$active" "$last_change" "$idle_alerted" "$sig" "$pending" "$pending_at" >"$state/vars"
}

case "${1:-watch}" in
ack)
  f=$2; [ -f "$f" ] || f="$dir/$2"
  hash_of "$f" >"$state/seen-$(basename "$f")"
  load; [ "$pending" = "$(basename "$f")" ] && pending=""; save
  echo "acked $(basename "$f")"; exit 0 ;;
review-start)
  touch "$state/reviewing"; echo "review started"; exit 0 ;;
review-end)
  rm -f "$state/reviewing"; load; sig=$(tree_sig); active=0; idle_alerted=0; last_change=$(now); save
  echo "review ended"; exit 0 ;;
watch) ;;
*) echo "usage: $0 watch|ack <report>|review-start|review-end" >&2; exit 2 ;;
esac

load
while true; do
  for f in "$dir"/*-report.md; do
    [ -f "$f" ] || continue
    name=$(basename "$f"); h=$(hash_of "$f")
    if [ "$(cat "$state/seen-$name" 2>/dev/null)" != "$h" ]; then
      if [ -z "$pending" ]; then
        pending=$name; pending_at=$(now); echo "$h" >"$state/pending-hash"
      elif [ "$pending" = "$name" ] && [ "$(cat "$state/pending-hash" 2>/dev/null)" != "$h" ]; then
        pending_at=$(now); echo "$h" >"$state/pending-hash"   # still being written
      fi
    fi
  done

  s=$(tree_sig)
  if [ "$s" != "$sig" ]; then
    sig=$s
    if [ ! -e "$state/reviewing" ]; then
      last_change=$(now)
      [ -n "$pending" ] && pending_at=$(now)   # worker still editing: keep settling
      if [ "$active" = 0 ]; then active=1; idle_alerted=0; fi
    fi
  fi

  if [ -n "$pending" ] && [ $(( $(now) - pending_at )) -ge "$settle" ]; then
    f="$dir/$pending"
    st=$(grep -m1 -i '^Status:' "$f" | tr -d '\r')
    echo "REPORT READY $(ts) $pending | ${st:-no Status line} | $(cd "$repo" && git status --porcelain=v1 | wc -l) changed paths in tree"
    active=0; idle_alerted=0; save; exit 0
  fi

  if [ "$active" = 1 ] && [ "$idle_alerted" = 0 ] && [ -z "$pending" ] &&
     [ $(( $(now) - last_change )) -ge "$idle_after" ]; then
    idle_alerted=1; save
    echo "IDLE $(ts) tree unchanged for $((idle_after / 60)) min after activity and no new report: the worker may have exited without a report | $(cd "$repo" && git status --porcelain=v1 | wc -l) changed paths"
    exit 0
  fi

  save
  sleep "$poll"
done
