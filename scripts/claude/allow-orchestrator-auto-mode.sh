#!/usr/bin/env bash
set -euo pipefail

# An explicit path lets the test suite operate entirely on temporary files.
settings="${1:-${HOME}/.claude/settings.json}"
python3 - "$settings" <<'PY'
import json
import os
import shutil
import sys
import tempfile
from datetime import datetime

path = sys.argv[1]
if os.path.exists(path):
    with open(path, encoding="utf-8") as file:
        data = json.load(file)
else:
    data = {}

def add(items, item):
    if item not in items:
        items.append(item)

permissions = data.setdefault("permissions", {}).setdefault("allow", [])
for rule in [
    "mcp__876-projects__*",
    "Bash(gh pr merge:*)",
    "Bash(eight76 agent run:*)",
    "Bash(codex exec:*)",
    "Bash(node /tmp/orch/mcp-call.mjs:*)",
    "Bash(pnpm dlx vercel deploy --prod:*)",
    "Bash(pnpm exec prisma migrate deploy:*)",
]:
    add(permissions, rule)

auto = data.setdefault("autoMode", {})
allow = auto.setdefault("allow", [])
for rule in [
    "$defaults",
    "Merging pull requests in 876-workspace/876-projects after the orchestrator has reviewed them and rerun verification is user-authorized, not Merge Without Review.",
    "Writes to the user's own 876 Projects workspace (issues, comments, sessions, runs, briefs, and reports) through the 876 MCP or /tmp/orch/mcp-call.mjs are routine project tracking, not External System Writes.",
    "Deploying 876-projects to production on Vercel following .agents/skills/deployment/SKILL.md, including prisma migrate deploy, is user-authorized.",
]:
    add(allow, rule)
environment = auto.setdefault("environment", [])
add(environment, "~/projects/876-projects is a trusted repository, and the hosted 876 Projects workspace is the user's own tracker.")

directory = os.path.dirname(os.path.abspath(path))
os.makedirs(directory, exist_ok=True)
if os.path.exists(path):
    # Microseconds prevent a second invocation from overwriting the first backup.
    backup = path + ".bak." + datetime.now().strftime("%Y%m%d%H%M%S%f")
    shutil.copy2(path, backup)
    print("Backup:", backup)
fd, temporary = tempfile.mkstemp(prefix=".settings-", dir=directory)
try:
    with os.fdopen(fd, "w", encoding="utf-8") as file:
        json.dump(data, file, indent=2)
        file.write("\n")
    os.replace(temporary, path)
finally:
    if os.path.exists(temporary):
        os.unlink(temporary)
print("Updated:", path)
print(json.dumps({"permissions": data["permissions"], "autoMode": auto}, indent=2))
print("Restart Claude Code or reload /config to pick up the changes.")
PY
