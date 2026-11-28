#!/bin/bash
# Zero-token usage snapshot of every agy and Claude account on hz-main.
# Prints one line per bucket: account bucket window remaining reset
cd /tmp || exit 0
for pair in agy1:/root agy2:/root/agy2-home agy3:/root/agy3-home; do
  name=${pair%%:*}; home=${pair#*:}
  HOME=$home timeout 40 /root/.gemini/bin/agy -p /usage --output-format json </dev/null 2>/dev/null \
    | python3 -c '
import json,sys
name=sys.argv[1]
try: d=json.load(sys.stdin)
except Exception: print(f"{name} unreadable"); sys.exit()
for g in d.get("command",{}).get("data",{}).get("groups",[]):
  grp="gemini" if g["name"].startswith("Gemini") else "claude-gpt"
  for b in g.get("buckets",[]):
    f=b.get("remaining_fraction")
    if f is None: continue
    w=b.get("window"); r=(b.get("reset_time") or "")[5:16]
    print(name, grp, w, str(round(f*100))+"%", r)
' "$name"
done
for pair in claude:/root/.claude claude2:/root/.claude-account2; do
  name=${pair%%:*}; dir=${pair#*:}
  CLAUDE_CONFIG_DIR=$dir timeout 40 claude -p /usage </dev/null 2>/dev/null \
    | grep -iE "Current (session|week)" | sed -E "s/^ *Current /$name /; s/: */ /" | awk '{$1=$1; print}'
done
# Codex: app-server JSON-RPC account/rateLimits/read (no model turn)
(printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"clientInfo":{"name":"usage-feed","version":"0"}}}' '{"jsonrpc":"2.0","method":"initialized"}' '{"jsonrpc":"2.0","id":2,"method":"account/rateLimits/read"}'; sleep 6) \
  | timeout 15 codex app-server 2>/dev/null | grep '"id":2' | python3 -c '
import json,sys,datetime
try: r=json.loads(sys.stdin.readline())["result"]["rateLimits"]
except Exception: print("codex unreadable"); sys.exit()
for k,n in (("primary","5h"),("secondary","weekly")):
  w=r.get(k) or {}
  if w.get("usedPercent") is None: continue
  t=datetime.datetime.utcfromtimestamp(w["resetsAt"]).strftime("%m-%dT%H:%M") if w.get("resetsAt") else ""
  print("codex", "codex", n, str(100-int(w["usedPercent"]))+"%", t)
'
