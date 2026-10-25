# Use harness tools for repository actions

**Read when:** choosing repository editing or connector tools.

**Skip when:** the task does not involve repository editing or connector tools.

User instruction: use the active coding harness's tools for relevant repository actions.

- Create, modify, move, or delete text files with the harness's native editing tool. In Codex, use `apply_patch`.
- Do not use Python, shell redirection, heredocs, `sed -i`, or other command-based file rewriting as a substitute for the editing tool.
- Use command execution tools for read-only inspection, package commands, builds, and authorized verification.
- Use the relevant connector tools for tracker and external application operations.
- If a required action is unsupported by a native tool, explain the limitation before using a fallback. Do not silently replace native editing with a script.

This instruction applies to implementation, documentation, planning files, and handoff reports.
