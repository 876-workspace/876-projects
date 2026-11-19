---
title: Agent routing, launch profiles, and route health
summary: Configure host-local launch profiles, role routing policies, zero-LLM preflight checks, quota suspension, and single automatic fallback.
layer: guides
kind: feature
sources:
  - cli/src/daemon/profiles.ts
  - cli/src/daemon/preflight.ts
  - cli/src/daemon/quota.ts
  - apps/api/src/modules/delivery/delivery.route-health-service.ts
  - apps/api/src/modules/delivery/delivery.routes.ts
replaces:
  - /root/projects/876-projects/docs/architecture/agent-routing.md
---

# Agent routing, launch profiles, and route health

876 Projects routes worker delegations across multiple AI harnesses and accounts using host-local launch profiles, server-side role fallback policies, zero-LLM preflight checks, and dynamic quota-aware route health tracking.

## In plain words

Instead of hard-coding a single CLI command or launching workers onto an exhausted account, each host declares named launch profiles and each workspace defines preferred fallback lists per role. Before starting a worker, the local daemon verifies workspace readiness, harness binaries, authentication, model validity, execution policy, and route health. If an unpinned route hits quota at startup, the daemon automatically falls back once.

## How to use it

### Manage host-local launch profiles

Manage profiles with `eight76 profiles` (`list`, `add`, `remove`, `check`). Each profile specifies:

- `harness`: Harness CLI binary (such as `codex`, `claude`, `agy`, or `opencode`).
- `model`: Model identifier (such as `gpt-5` or `claude-sonnet-4-5`).
- `effort`: Reasoning effort label passed to the harness (for example `low`, `medium`, or `high`; the daemon accepts any non-empty value and the harness decides what it means).
- `access`: Permission mode (`standard` or `trusted`).
- `env` and `args`: Extra environment variables and CLI arguments.
- `minMemoryMb` and `maxRuntimeMs`: Host memory requirement and hard runtime cap.

### Set role routing policies

When a delegation omits an explicit target profile or `{ harness, model, effort }`, the daemon resolves candidates from the organization's role routing order configured via `eight76 routing set` across roles (`implementer`, `researcher`, `reviewer`, `verifier`, `planner`, `documenter`).

## How it works

### Zero-LLM preflight checks

Before spawning any worker process, the daemon runs five local and ledger checks without calling an LLM:

1. **Workspace integrity:** Verifies `cwd` exists and checks whether dependencies are missing (returning `projects/workspace-not-installed` when a package manifest exists without installed dependencies unless `--install` opts into running a frozen install).
2. **Harness availability:** Verifies the harness CLI binary is present and runnable.
3. **Authentication:** Runs the harness's registered auth status check when defined.
4. **Model existence:** Validates the requested model against cached listings and the AI catalog seed (`projects/invalid-model`).
5. **Execution policy and route health:** Drops candidates refused by project execution rules first, then skips routes marked `suspended` for quota or auth exhaustion (`projects/route-suspended`).

Preflight failures mark the Execution `startup_failed` with a classified end reason and typed error code.

### Route suspension and single automatic fallback

When a worker exits due to quota exhaustion or rate limits, the daemon parses any reported reset delay (such as `"Resets in 16h20m"`) and reports the route as `suspended` until `resetAt`. Suspended routes are skipped during automatic selection and restored once `resetAt` passes or the route succeeds again.

For managed delegations **without an explicit pinned target**, if the chosen profile fails startup or exits immediately from quota exhaustion, the daemon performs **at most one automatic fallback**:

1. Suspends the failed route with its parsed reset time.
2. Creates one continuation attempt on the same Brief with a `fallback after <reason> on <profile>` continuation note.
3. Launches the continuation on the next healthy profile in the role's routing sequence.

The `fallback after` prefix ensures automatic fallback never chains into infinite retry loops even across daemon restarts.

{% under-the-hood title="Under the hood" targetEntity="module:cli/daemon" %}
Host profiles are stored in `~/.876/profiles.json` (`cli/src/daemon/profiles.ts`), preflight runs in `cli/src/daemon/preflight.ts`, and route health endpoints (`GET`/`POST /v1/organizations/:organizationId/delivery/route-health`) live in `apps/api/src/modules/delivery/delivery.route-health-service.ts` and `delivery.routes.ts`.

{% source path="cli/src/daemon/profiles.ts" role="owner" /%}
{% source path="cli/src/daemon/preflight.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/delivery/delivery.route-health-service.ts" role="owner" /%}
{% /under-the-hood %}
