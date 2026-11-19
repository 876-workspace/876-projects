---
title: Connect a harness to 876 Projects
summary: Connect an AI coding harness to 876 Projects with one browser login, configure hooks and MCP automatically, and verify with doctor.
layer: guides
kind: quickstart
sources:
  - cli/src/integration/connect.ts
  - cli/src/integration/connect-oauth.ts
  - cli/src/integration/credentials.ts
  - cli/src/integration/doctor.ts
  - cli/src/integration/setup.ts
replaces:
  - /root/projects/876-projects/docs/projects/agent-connect-skill.md
  - /root/projects/876-projects/docs/architecture/agent-connect.md
---

# Connect a harness to 876 Projects

Connect any supported AI harness (Claude Code, Codex, OpenCode, Cursor, Antigravity, Cline, or Kilo) using a single browser login flow without pasting API keys.

## Before you begin

- Ensure Node.js (`npx`) is available in your shell.
- Have access to your 876 Projects account in a browser (on a local workstation or a separate device when running over SSH or inside a container).

{% callout type="note" title="Server OAuth rollout status" %}
The interactive `eight76 connect` CLI client is shipped, while the server-side OAuth authorization endpoints are still being rolled out. If `connect` reports a missing authorization endpoint, only the user should decide whether to run the API-key fallback (`eight76 login --org <organizationId> --key -`).
{% /callout %}

{% visibility for="agents" %}
Never ask the user for an API key, platform key (`876_sk_...`), organization ID, or project ID. Do not open, edit, or paste secrets into the credentials file. If `connect` fails with a fallback hint, report the exact missing endpoint verbatim and let the user run `eight76 login` themselves.
{% /visibility %}

## Steps

{% steps variant="numbered" %}
{% step title="Run connect to authenticate and configure harnesses" scope="client" expanded=true %}
Run the connect command to discover the server, sign in via your browser, choose your organization and project, and configure every detected harness automatically:

{% code-tabs syncKey="codeLanguage" %}
{% code language="bash" title="Desktop (browser)" %}
```bash
npx -y @876/projects@latest connect
```
{% /code %}
{% code language="bash" title="Headless / SSH (--device)" %}
```bash
npx -y @876/projects@latest connect --device
```
{% /code %}
{% /code-tabs %}

On headless terminals (when standard input is not a TTY or when `--device` is passed), the command automatically uses the device authorization flow and prints a verification URL and short user code you can approve from any device. Pass `--url <origin>` (or set `PROJECTS_WEB_URL`) to target a non-default deployment, and `--json` for machine-readable output.
{% /step %}

{% step title="Verify the installation with doctor" scope="client" expanded=true %}
Run the diagnostic check and confirm every check reports `ok`:

{% code language="bash" title="Verify setup" %}
```bash
eight76 doctor
```
{% /code %}

If any check fails, run the suggested repair command (`eight76 setup` or `eight76 mcp sync`) once and re-run `eight76 doctor`.
{% /step %}

{% step title="Re-sync harnesses after upgrades or new tools (optional)" scope="client" expanded=false %}
`connect` already configures detected harnesses non-interactively. Re-run setup later only when you install another harness or upgrade the CLI to pick up new hooks:

{% code language="bash" title="Re-configure detected harnesses" %}
```bash
eight76 setup --yes
```
{% /code %}
{% /step %}
{% /steps %}

## Result

Your per-device OAuth access and refresh tokens are stored with `0600` file permissions, detected harnesses are wired with 876 Projects MCP and hooks, and `eight76 doctor` exits `0` with all checks passing.

## Next

- Read the Agent sessions and MCP guide to see how native todos, Brief context, and managed delegation work inside your harness.

{% under-the-hood title="Under the hood" targetEntity="module:cli/integration" %}
Implemented in `cli/src/integration/connect.ts`, `cli/src/integration/connect-oauth.ts`, `cli/src/integration/credentials.ts`, `cli/src/integration/setup.ts`, and `cli/src/integration/doctor.ts`. Credentials are stored at `~/.config/876/credentials.json` (`0600`, version 2) while preserving version 1 fields for backward compatibility.

{% source path="cli/src/integration/connect.ts" symbol="commandConnect" role="owner" /%}
{% source path="cli/src/integration/connect-oauth.ts" role="owner" /%}
{% source path="cli/src/integration/credentials.ts" symbol="readConnectAccessToken" role="owner" /%}
{% /under-the-hood %}
