# Projects guidance and deterministic tracking

Projects keeps enforcement separate from explanatory guidance. Tool schemas,
authorization, lifecycle transitions and observed runtime leases own facts.
Guidance explains the workflow; it cannot prove activity, understanding or
completion. A guidance outage does not introduce a gate on authorized engineering.

## Protected source and rollout

`packages/projects/src/guidance/core-source.json` owns the local Core, managed
entrypoint block and candidate bundled server instructions. The generator in
`apps/projects-mcp/scripts/sync-guidance-contract.mjs` checks byte drift and word
budgets. The local Core is 638 words; the candidate initialize instructions are
211 words. The existing full operating guide and its Claude symlink remain the
default during shadow evaluation.

`PROJECTS_GUIDANCE_MODE=shadow` preserves existing initialize instructions and
adds resolved cards to implementation intake. An explicitly selected `canary`
runtime uses the bundled small initialize contract. Neither mode makes a network
request during MCP initialize. Changing the package mode does not publish registry
content or rewrite repository entrypoints.

Before replacing the legacy guide requirement, collect primary-harness canary
cohorts and compare time to tracking, observed Live, Task sync and completion
evidence. `guidance:baseline` reports word/byte counts and a clearly labeled token
estimate; it does not establish model-tokenizer counts or statistical
non-inferiority. Console administration and broad cutover follow the validated
rollout gate rather than bypassing it.

## Registry and transports

The Projects API owns system-only artifacts and immutable revisions. PostgreSQL
constraints refuse non-system ownership/scope and oversized bodies; a trigger
refuses revision updates/deletes. Cards and targeting change through new
revisions. Seed synchronization creates missing artifacts/drafts without
publishing. Console-owned artifacts report seed drift without creating competing
drafts.

Releases use per-artifact canary/stable pointers with optimistic pointer guards.
Stable promotion requires the selected canary revision. Rollback selects a
previously stable revision. Protected artifacts cannot retire. Creation, drafting
and release actions record the authenticated service actor. The current API uses
the existing platform operator tier; granular Console permissions belong to the
subsequent administration surface.

Runtime endpoints are organization-context `/guidance/resolve` and
`/guidance/:slug?revision=N`. Operator endpoints are `/guidance-admin`,
`/guidance-admin/:slug`, `/revisions` and `/releases` below the same organization
root. Exact revision reads require release audit evidence and never expose drafts.
The pure resolver consumes channel-selected revisions. Execution identity selects
the harness/worker role; Run context supplies topology and objective Task/evidence
state. Live compliance uses the exact execution-bound observed lease.

MCP exposes `guidance_resolve` and `guidance_get`. Catalog discovery uses resolve
mode, not another permanent tool. Immutable Resources use
`projects-guidance://system/{slug}/{revision}` and return the same body/digest.
Bodies are verified against SHA-256 and can be cached under
`~/.876/cache/guidance` (`PROJECTS_GUIDANCE_CACHE_DIR` overrides the root). Only
explicit immutable revisions may use that cache. Resolution caching never reuses
an observed Live claim; degraded last-known-good responses mark compliance
unknown. Bundled cards preserve essential rules when the server is unavailable.

Exposure storage records operational resolution identity, revision, boundary,
harness and timestamp with per-execution/revision/boundary deduplication. It does
not record prompts, transcript bodies, private reasoning or claim understanding.
The installed MCP SDK exposes Tools and Resources; no verified host-visible Skills
transport has been established. Skills remain disabled pending the separate spike.

Every successful MCP tool response carries a concise tracking reminder, including
Issue reads before an agent has registered. Attributed calls refresh server-side
compliance facts and surface missing leases or Tasks; an Issue read never silently
creates a Run. GitHub/PR and reconciliation responses explicitly require linked
evidence, current Tasks and a Report. PR ready is an outcome only when agreed;
PR creation, update or merge does not automatically complete a Run. A waiting
execution stops renewing native presence rather than staying artificially Live.
Recent server activity remains a separate presence signal from a native lease.
Successful delegated writes update activity using the verified credential's
Execution, never an Issue's most recent agent or caller-supplied session. Reads,
failed writes, guidance lookups and presence traffic do not advance that work
clock. A separate `lastServerActivityAt` field preserves meaningful-work clocks,
Task progress and session lease metadata. Existing delivery events continue to own
delivery mutations; the boundary observes other authorized domain writes. An expired lease yields an activity-based Recent signal when attributed
work continues; it does not become Live or infer completion.

## Setup and native presence

`876 projects init` finds the repository root, preflights all managed markers and
symlinks, preserves outside content and invokes the trusted MCP registration
adapters. `--dry-run` prints proposed file bytes and registration changes without
writing. `doctor --check` fails on unhealthy managed contract state. Registration
and activation remain separate; readiness reports activation unverified until
checked in the actual harness. Claude imports of AGENTS avoid duplicate blocks.
Customer repositories do not receive legacy aliases.

The experimental OpenCode plugin observes native `session.status`/`session.idle`
events, retains its own lease capability while idle and renews only during native
activity. It ignores unrelated sessions and message/tool payloads. Installation
is opt-in through `PROJECTS_PRESENCE_OPENCODE=1` with actual session/execution
lineage. Mocked lifecycle tests do not establish fully Live-capable support;
native active/idle/resume acceptance remains necessary. See the
[OpenCode plugin contract](https://opencode.ai/docs/plugins/).

An arbitrary child command cannot renew or finalize an inherited interactive
execution. Process wrappers own only the execution they actually registered;
native observers remain the supported route for interactive roots.

## Delegated credentials and durable reconciliation

A delegated MCP can start with `PROJECTS_DELEGATION_TOKEN` and organization context
without a platform secret. The API verifies the token on every request and applies
an exact worker route/capability/target allowlist. Own-session binding uses a
delegated source identity. Cross-tenant/execution access, operator mutations,
borrowed sessions and revoked tokens fail closed. Unsupported worker operations
remain denied; MCP presentation never replaces server authorization.

Software reconciliation is durably enqueued before execution. Stable source
identity plus a payload fingerprint detects replay drift. Claims use row locks and
`SKIP LOCKED`; expired claims recover, and attempt guards prevent stale settlement.
Failures retain safe error codes and bounded exponential retries. The protected
`/internal/reconciliation/drain` endpoint processes the queue. It does not infer
completion or documentation evidence from silence.

GitHub's signed terminal merge receipts update matching connected-repository PR
link evidence. They retain only validated merge metadata and never PR descriptions,
Issue acceptance or Run completion. Existing receipt deduplication/claiming owns
delivery retries. See [GitHub webhook payloads](https://docs.github.com/en/webhooks/webhook-events-and-payloads#pull_request).

The operator-only historical reconciliation route accepts only pre-October-2026
legacy Runs with no active executions. It records basis, trusted actor, source
evidence, timestamp and explicit missing evidence. The terminal result is always
partial; fresh/tracking-v2 Runs keep normal completion requirements, and no Plan,
Report, Verification or execution result is invented.
