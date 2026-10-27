# Claude Code orchestration permissions

When you explicitly authorize orchestration of 876 Projects, run
`bash scripts/claude/allow-orchestrator-auto-mode.sh` yourself. The installer
merges the scoped rules into Claude Code settings and saves a timestamped backup.
Existing rules, including soft denials, are preserved. Restart Claude Code or
reload `/config` to apply the settings.

To undo, choose the appropriate `~/.claude/settings.json.bak.<timestamp>` and
copy it over `~/.claude/settings.json`. This restores the whole earlier file,
so account for any settings changes made since the backup.
