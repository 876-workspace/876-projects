# Runtime history integrity and retention

Runtime events are transport-authenticated with a bearer observer credential.
`transportAuthVersion` describes that transport contract; it is not an event
signature. No per-event cryptographic signing is claimed. Tokens are hashed,
short-lived, revocable, and restricted to the observer's native session and harness.

Native session identity is tenant + harnessKey + externalSessionId, with an
adapterInstanceId identifying each runtime incarnation. Binding generations
distinguish ownership intervals; source IDs deduplicate only within their
observer. Registration of a replacement incarnation atomically stops its
predecessor and revokes predecessor credentials. Different harnesses remain
isolated. Unreported adapter identities receive a fresh server-generated ID.

The launcher uses a known native session identity or, for direct new Claude
launches, selects a UUID through the native `--session-id` option. Resume/continue
and wrappers without an explicit known session launch with a telemetry warning;
they never receive credentials for a fabricated launcher session. Codex telemetry
configuration remains host-owned and is not rewritten by the launcher.

Append-only means source identity, kind, source timestamps, scrubbed attributes
and credential provenance cannot be rewritten through the runtime API. A later
claim may associate an eligible unbound event with an Execution; that is metadata
association, not rewriting observed evidence. Repeated ingest returns the stored
event. Turns/items/projections/rollups are derived mutable records, not immutable
semantic verification. Runtime events never satisfy semantic gates.

History is retained until explicit tenant erasure. There is no automatic age-based
purge in this rollout. A future bounded retention worker must define its cutoff,
export policy and purge ordering before it is enabled; projection cleanup alone
must not erase the flight recorder.

| Relationship                             | Deletion policy                                                |
| ---------------------------------------- | -------------------------------------------------------------- |
| Tenant → runtime rows                    | Tenant erasure cascades owned runtime data                     |
| Observer → credentials, bindings, events | Restrict hard deletion; stop/revoke observers instead          |
| Credential → events                      | Retained opaque ID; revocation never deletes events            |
| Binding → events                         | Retained opaque ID; ending a binding never deletes events      |
| Execution → turns/items/projection       | Opaque reference; execution lifecycle does not delete history  |
| Run/Task/Execution → rollups             | Opaque references; rollups are recomputable diagnostics        |
| Item → model call                        | Cascade derived call metadata when explicitly purging the item |

Tenant erasure must purge dependent runtime history and credentials before
observers when the database's restrictive constraints require ordering. No
observer deletion endpoint is exposed. Semantic resource deletion does not
implicitly erase runtime evidence. UI must tolerate retained IDs with no current
semantic resource and must not infer task completion from a rollup.

Compact Live shows server display state and semantic task context. Raw tool/model
activity stays in Delivery. Delivery continues item cursors, deduplicates repeated
semantic/turn metadata and bounds rendered entries to a 100-entry window.

Before opening a PR, run `node scripts/check-pr-policy.mjs --input <metadata.json>`
with `{ pr, files }` in GitHub REST pull-request/file shape. The same check runs in
CI. The `integration-pr` label is a maintainer approval escape hatch for a completed
integration branch, never a replacement for phase review or latest-head checks.

## Local ingestion measurement

The guarded disposable-Postgres repository smoke applies the full migration
chain, verifies credential rotation/incarnation isolation and counter rollback,
then ingests 100 bound tool events. On the local test host the corrected batch
took 945ms, issued 716 queries including 401 writes, and used one transaction.
The previous implementation took 1791ms and issued 1011 queries without a batch
transaction. These are local measurements, not production throughput guarantees.
Per-event projection ordering is preserved; further write folding requires
measurement against representative concurrent workloads before rollout.
