# Development resume

Known implementation continuations use `development_resume`, followed immediately
by `git status`, `git diff` and inspection of modified files. New work continues
to use the existing intake/start operations. A successful resume replaces startup
Issue/Run discovery, Plan/Task reads and initial presence verification.

The shared `DevelopmentResumeInput` and `DevelopmentResumeResult` contracts are
exposed through `client.delivery.resume()` and `POST /delivery/resume`. The MCP
host supplies its actual native session identity; an explicit copied identity
cannot override the transport. An operator caller must hold current native-session
implementation/fix authorization. Delegated callers are restricted to their own
Execution, Run, Issue and native session by both MCP and API guards.

## Assignment and runtime

Resolution prefers an explicit Run, then an Issue's eligible Run, the delegated
Execution, the current native-session binding, a stable source reference,
repository/branch plus known user lineage, and finally a unique unfinished
assignment. An ambiguous result contains candidates and creates no session or
Execution. Terminal Runs require a new Run; they are never reopened.

An eligible matching runtime reuses its Execution. Reported immutable identity
changes produce a successor; unknown identity can be refined without replacing
an Execution. The canonical runtime identity comparator serves both admission
and takeover fencing. A genuine model change in the same native session can
replace its predecessor, while a fresh owner in another session remains fenced.
Successor lineage is recorded in an immutable, idempotently keyed
`execution.continued` event, including when its predecessor was already terminal.

The API derives admission and the observation timestamp through the canonical
admission service. Both supported observer heartbeats and legacy observed leases
are accepted; registration and a running status never establish presence.

If attachment is needed, the MCP handler starts the existing native companion
with an ingestion-scoped observer credential retained in memory. Readiness waits
for both its real lease observation and authenticated observer heartbeat; the
companion revokes its credential on shutdown. It then obtains the authoritative
result inside the same model-visible tool call. Context is assembled only after
admission, so initial attachment does not load the implementation packet twice.
No MCP tool calls another MCP tool. Internal typed HTTP coordination is separate
from the one-call model-visible budget.

Explicit ownership, authorization and observer failures remain blocking and
actionable. A busy fresh runtime asks the caller to wait for the owner; it does
not suggest infrastructure repair. A missing/degraded observer permits the
trusted repair path. No path fabricates a lease or replaces an Execution merely
to reset observation.

## Current context

The envelope includes Project/Issue/Run identity, known branch metadata, the exact
pinned Plan revision, current Tasks and native-sync health, Verification and
acceptance criteria, the latest root implementation/handoff summary, recent Issue
comments, attachment metadata, linked Discussion summaries and dependencies.

Each section declares authoritativeness, completeness, counts and truncation.
Unavailable sections remain explicitly unavailable rather than becoming valid
empty data. Expected subordinate-service failures are nonblocking warnings;
unexpected faults retain the normal service error behavior. `contextCompleteness`
summarizes the packet. `doNotRepeat` never suppresses a necessary read of a missing
or truncated Plan/Task section.

The default limits are deterministic encoded-byte budgets:

| Content | Budget |
| --- | ---: |
| Issue description | 12,000 |
| Plan text | 48,000 |
| Open Tasks | 16,000 |
| Pending Verification/criteria | 6,000 |
| Latest report summary | 4,000 |
| Recent comments | 24,000 |
| Attachment manifest | 10,000 |
| Linked Discussions | 8,000 |
| Dependencies | 4,000 |

List budgets retain complete entries. Text budgets expose a locator for a
deliberate full read. A section's `continuationCursor` is a JSON tool/arguments
locator; paged resource cursors are nested inside it. Plan continuation reads the
Run's pinned revision. Comment and Discussion continuations preserve their order
and Issue filter. A large Issue description already present verbatim in the
returned Plan is replaced by an explicit `contentReferences` pointer.

Raw attachment bytes, archived transcripts/traces, historical Plan revisions,
unrelated Discussion bodies and old report bodies are excluded. Focused resource
tools remain available for deliberate deep reads.

Discussion links use the additive `projects_discussion_issue_links` relation.
The Discussion service validates both ends against the same Project before a
link is written. The typed `discussions.setIssueLink()` operation owns linking;
`discussions.list({ issueRef })` and the MCP `discussions_list({ ref })` filter
pages to explicitly linked Discussions. Resume never enumerates project history.

Native checklist synchronization is not a resume mutation. Resume reports the
current session's latest mirror state and treats unsupported/degraded sync as
nonblocking. Task-sync errors retain `blocking`, `retryable` and `nextAction`
metadata through HTTP, SDK and MCP. Deterministic failures do not invite an
identical retry; stable Projects Tasks remain the fallback.

## Versions, compatibility and telemetry

`contextVersion` is a bounded composite of section content hashes and the exact
session/Execution binding. Supplying `knownContextVersion` omits unchanged
sections for that runtime. Unknown versions request a full packet. A successor
Execution receives a full bounded packet even if it shares a native session.
Versions are context hints, never credentials or authorization evidence.

Issue-targeting tools expose `ref` consistently. The transport normalizes the
deprecated `issue` and `issueId` aliases for existing v1 MCP clients while
preserving each original tool's cross-field validation. The aliases can be
removed at the next deliberate MCP breaking-version boundary.

Structured MCP telemetry records `projects.mcp.resume_startup_calls` from actual
tool invocations before readiness and `projects.mcp.redundant_resume_read` for
successful same-assignment reads of authoritative, untruncated context without
an intervening mutation. It also records execution reuse/succession, ambiguity,
runtime degradation and context truncation. Telemetry warns; it does not deny a
read. Production p50/p95 targets require deployed measurements. Repository-action,
edit-time and token-cost measurements require harness telemetry and are not
inferred from Projects activity.

## Verification and rollout

Unit and MCP tests cover deterministic resolution, authorization, terminal Runs,
partial context, encoded-byte limits, valid continuation locators, deltas,
compatibility schemas, native attachment and redundant-read telemetry. The guarded
loopback `delivery_test` PostgreSQL suite covers a TRI-2-shaped assignment,
successor lineage and retry reuse, same-session model changes, fresh-owner fencing
and linked Discussion isolation.

The additive Discussion-link migration, Projects API deployment and MCP host
update are separate rollout operations. Local verification does not establish
production availability or measured startup percentiles.
