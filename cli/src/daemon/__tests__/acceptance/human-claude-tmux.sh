#!/bin/sh
# Row 22 on a real machine: a human `claude` in tmux is shown as observed, with
# turns and tools from its transcript, and the daemon never signals it.
# Run on claudebox with the daemon running and `liveCapture` not off.
. "$(dirname "$0")/lib.sh"
need eight76
need tmux
SESSION=acceptance-human-claude
step "start claude in tmux (you will type to it)"
tmux new-session -d -s "$SESSION" "claude" || { failed tmux-started "tmux could not start"; finish; exit 1; }
pid=$(tmux list-panes -t "$SESSION" -F '#{pane_pid}' | head -n 1)
printf '%s\n' "$pid" >"$ACCEPTANCE_OUT/pane-pid"
printf 'Attach (tmux attach -t %s), ask claude to read README.md, then detach (Ctrl-b d).\n' "$SESSION"
manual did-work "You asked claude to read a file in the tmux session"
sleep 10
capture children eight76 children --json
manual shown-observed "876's Agents page lists that claude as OBSERVED (not managed), with its turns and its Read tool call"
# Still alive and untouched: the daemon must not signal a process it did not start.
if kill -0 "$pid" 2>/dev/null; then passed not-signalled "pane process $pid still running"; else failed not-signalled "pane process $pid is gone"; fi
tmux kill-session -t "$SESSION" 2>/dev/null
finish
