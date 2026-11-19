---
title: Vercel deploy gating runbook
summary: How the Vercel ignored build step uses the Turborepo dependency graph to skip unaffected monorepo deployments safely.
layer: operations
kind: runbook
sources:
  - scripts/vercel-ignore-build.mjs
  - apps/api/vercel.json
  - apps/console/vercel.json
  - apps/invoice/vercel.json
replaces:
  - /root/projects/876/docs/vercel-deploy-gating.md
---

# Vercel deploy gating runbook

**Owner:** Platform Engineering (`scripts/vercel-ignore-build.mjs`).

Every deployable app and API in the `876` monorepo is a separate Vercel project pointed at the same repository (14 wired projects). Without build gating, every single push queues all 14 deployments and risks exhausting daily Vercel deployment quotas.

## Trigger / Deploy

Each app's `vercel.json` configures Vercel's **Ignored Build Step** to invoke the shared gate script with its exact workspace package name:

{% code language="json" title="Example apps/console/vercel.json" %}
```json
{
  "ignoreCommand": "node ../../scripts/vercel-ignore-build.mjs @876/console-app"
}
```
{% /code %}

Vercel executes `ignoreCommand` from the project's Root Directory after git clone and before package installation:

- **Exit `0` (`SKIP`):** Vercel cancels the build.
- **Exit `1` (`DEPLOY`):** Vercel proceeds with install and deployment.

### Wired Vercel projects (14)

`@876/app` (`apps/876`), `@876/api`, `@876/billing-api`, `@876/communications-api`, `@876/console-app`, `@876/crm-api`, `@876/documents-api`, `@876/enterprise`, `@876/invoice-app`, `@876/personalization-api`, `@876/storage-api`, `@876/time-api`, `@876/widgets-api`, and `@876/work-api`.

## Health & Dependencies

| Decision input | Behavior | Why |
| --- | --- | --- |
| Base git ref | Compares against `VERCEL_GIT_PREVIOUS_SHA` (last commit deployed for this project); falls back to merge-base with the default branch if absent or outside a shallow clone; **never** falls back to `HEAD^`. | Prevents skipped earlier builds or multi-commit pushes ending in a prose commit from withholding code changes. |
| Ignored paths (`BUILD_IRRELEVANT`) | Strips `docs/`, `tests/`, `.claude/`, `.agents/`, `.grok/`, `.github/`, `.vscode/`, `.idea/`, `*.md`/`*.mdx`, `LICENSE`, `.gitignore`, `.gitattributes`, `.prettierignore`, `.editorconfig`, and `playwright.config.ts`. | Stops documentation and agent-rule edits from rebuilding every project. |
| Dependency graph | Queries Turborepo for the package dependency graph only, then maps remaining changed files to owning workspaces. | Avoids literal directory filters (which miss `@876/core` / `@876/ui` changes) and avoids bare `turbo query affected` (which attributes unowned root files to every project). |
| Root-level changes (`pnpm-lock.yaml`, `turbo.json`, root config) | Unowned by any single workspace -> exits `1` (deploys all projects). | Ensures lockfile and toolchain changes propagate everywhere. |
| Any error (missing base ref, git failure, turbo failure) | Fails open to deploy (exits `1`). | A wasted build is cheap; a silently skipped build ships stale production code. |

## Roll back & Recovery

{% steps variant="numbered" %}
{% step title="Inspect Vercel build logs for the gate reason" scope="operator" %}
Every run prints `[vercel-ignore] <reason>` and either `skipping deployment` or `proceeding with deployment` to `stderr` in the Vercel deployment log.
{% /step %}

{% step title="Trigger a manual redeploy if a project was skipped unexpectedly" scope="operator" %}
Redeploy the target Vercel project from the Vercel dashboard (or push a workspace change) if an external environment variable changed without a code diff.
{% /step %}

{% step title="Add a new app to deploy gating" scope="operator" %}
Add `"ignoreCommand": "node ../../scripts/vercel-ignore-build.mjs <workspace-package-name>"` to the new app's `vercel.json`, using the exact `name` field from its `package.json`. No central allowlist needs updating because dependencies come automatically from the Turborepo graph.
{% /step %}
{% /steps %}

## Known failures

| Symptom | Cause | Mitigation |
| --- | --- | --- |
| Every project rebuilds on a single push | A root file outside `BUILD_IRRELEVANT` changed (such as `pnpm-lock.yaml`, `turbo.json`, or root `package.json`), or `VERCEL_GIT_PREVIOUS_SHA` was missing in a shallow clone without default-branch history. | Expected fail-safe behavior; verify the diff if unexpected, and keep prose/tooling metadata inside `BUILD_IRRELEVANT` paths. |
| Wrong workspace name passed to `ignoreCommand` | Package name in `vercel.json` does not match `package.json`. | Update `ignoreCommand` to match `package.json#name` exactly (the script fails open to deploy on unknown package names). |

## Settings & Sources

- Reads `VERCEL_GIT_PREVIOUS_SHA` (injected automatically by Vercel).

{% source path="scripts/vercel-ignore-build.mjs" role="owner" /%}
{% source path="apps/api/vercel.json" role="caller" /%}
{% source path="apps/console/vercel.json" role="caller" /%}
{% source path="apps/invoice/vercel.json" role="caller" /%}
