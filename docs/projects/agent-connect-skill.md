# Connect 876 Projects to this harness (SKILL.md as published)

This is the skill file the 876 Projects website hands out to agents and
harnesses (Claude Code, Codex, OpenCode, Cursor, Antigravity (agy), Cline, Kilo).
Agents: follow exactly; never ask the user for API keys or secrets.

---

name: 876-projects-connect
description: Connect this harness to 876 Projects with one browser login and
verify the setup. Use whenever the user asks to connect, set up, install or
wire 876 Projects, Projects MCP, or session tracking into this harness —
never when only answering questions about Projects.
---

# Connect 876 Projects

Run, in order, and show the user what happened:

1. **Connect (one browser login, no API keys):**

   ```bash
   npx -y @876/projects@latest connect
   ```

   - This opens a browser at 876 Projects. The user signs in normally and
     picks their organization and project.
   - On a machine with no browser (SSH, container), the command prints a URL
     and a code for the user to approve from any device.
   - **Never ask for an API key, platform key, `876_sk_…` token, or any other
     secret. `connect` does not use one.** If `connect` fails with a fallback
     hint, tell the user – only the user can decide to run
     `eight76 login --org <organizationId> --key -` themselves.

2. **Verify:**

   ```bash
   eight76 doctor
   ```

   Every check should be `ok`. If any check fails, run the suggested fix
   (`eight76 setup`, `eight76 mcp sync`) once, re-run `doctor`, and report
   the result with the exact check names.

3. Configure all detected harnesses (non-interactive) — `connect` already
   did this; only re-run it if the user later changes which machines are
   tracked:

   ```bash
   eight76 setup --yes
   ```

## Rules

- Do not open, edit, or paste anything into `~/.config/876/credentials.json`;
  the commands keep it 0600 and current.
- Do not ask the user for an organization id, project id, or key: `connect`
  and the consent page carry them.
- If the user is offline or headless, prefer the `--device` fallback:
  `eight76 connect --device`.
- Report failures verbatim (the command names the missing endpoint); do not
  fall back to printing or requesting keys.
