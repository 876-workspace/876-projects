# Progressive documentation for Projects work

Docs owns maintained software documentation. Plans own intended work through
dedicated Plan, PlanRevision and PlanAssociation persistence. Delivery owns Runs,
Executions, Reports and handoffs. SoftwareEntity is the internal software map.
These domains link through explicit work and evidence relationships without
sharing content identity. Docs Maintain requires `docs.maintain`.

## Storage and revisions

Pages belong to a tenant and Project and contain ordered sections. Sections have
an explicit owner, including authored prose and generated reference. Draft
revisions snapshot proposed sections; publication applies them to live sections
and appends publication history. Tenant and Project constraints apply throughout.

Draft creation and publication serialize on the page. Only one draft per page
and Run is created through the repository. Publication verifies snapshots
against current section versions under that lock. Competing publication leaves
stale drafts available for repair rather than overwriting newer work.

Plans never create Docs rows. Their immutable complete-body revisions use
canonical `planId` and `planRevisionId` pins. Change Tours live on the project
work surface, outside Docs routes, navigation and search.

Structural patches use `docs_apply`: adding, removing, reordering or renaming
sections requires the expected page structure version. Removal materializes
only at publication and removes obsolete search entries. Reparenting drafts
record the intended parent, validate project ownership and a maximum depth of
four below the root, and serialize publication through the project hierarchy
lock before the page lock. Concurrent moves cannot introduce a cycle. Stable
page keys remain unchanged. Conflicting drafts require repair.

## Impact and evidence

Source bindings connect Software Entities to repositories and contracts. Impact
resolution turns changed paths and contract fingerprints into Run documentation
obligations. Context reads return bounded page and section evidence. Patches
preserve generated-section ownership and authored-section version checks.

Reconciliation evaluates persisted revision evidence and matching generated
fingerprints. Generated evidence must belong to the obligated entity and cover
the obligated section. Blocked obligations remain visible as debt. Human waivers
require documentation management authority; delegated workers can propose
patches, attest their own work and record blockers within their scoped Run.

Post-merge reconciliation resolves impact, promotes compatible Run drafts,
refreshes supported generated references and records documentation health. It
does not accept or complete the Run. Generator renderers support bounded supplied
snapshots; automatic source collection is limited to sources wired by the
reconciliation service. Synthetic shadow tests are regression coverage, not
evidence of a measured production rollout.

## Signed merge publication

A closed-and-merged GitHub pull request arrives as a signed webhook, is
queued as a terminal merge receipt, and is processed per connected
repository: link state moves to merged first, then each explicitly linked
Run reconciles Docs once. The reconciled change set unions the Run's
recorded paths with the live PR file list, so an incomplete declaration
cannot hide impact; renames contribute both the new and old paths.
Publication stays version-guarded inside Docs, retries are safe, and the
flow never accepts or completes the Run.

Runtime-generated publication requires the deployed code SHA to equal the
verified default-branch merge SHA. Pending generated sections keep the durable
signed-merge receipt queued with bounded exponential retry intervals, so a
deployment catching up triggers another attempt. Successful no-op generation
does not keep the receipt pending. Missing or invalid source remains repairable
without relabeling stale snapshots as current or reverting the source merge.

Tenant and repository boundaries hold throughout: connections are scoped
by installation and repository, the signed URL must match the connected
repository, and Runs resolve within the connection tenant. A mismatched
connection is skipped with a warning so one stale record never blocks the
owning connection. Missing Runs and missing base revisions skip with a
warning instead of fabricating evidence; unmerged payloads are never
enqueued. PR file listing paginates at 100 per page and fails closed at
the documented 3000-file ceiling: the receipt retries rather than
reconciling over a silently truncated set. Listing requires Pull requests
read permission on the installation token.

## Shadow evaluation provenance and limits

Two corpora replay through the same dry-run resolver. The synthetic
corpus covers resolver mechanisms (contract, binding, behavioral,
unmapped, no-impact, and the flag cross-check). The real-PR corpus
replays 21 merged PRs (#851-#859, #865-#876 except gap numbers, recorded
2026-10-17 with exact base/head/merge revisions and full changed paths)
as path-only cases against the shared shadow seed graph: backend PRs
resolve Tier 2 obligations per matched entity, UI-only PRs resolve as
unmapped silence because the seed holds no apps/projects binding.

Replay metrics (recall, false-positive rate, unmapped rate) measure
resolver mechanics on the recorded corpora only. Reviewed-no-change,
missed-impact audit, and debt-age rates need production attestations and
stay explicitly unmeasured. Work-narrative reporting samples at most 200
published sections through deterministic content lint; an empty sample has a
null rate. Judge-model evidence is unmeasured until explicitly sampled.
Full replays seed the target database and
must run on a disposable loopback database, never a shared environment;
`--validate-only` checks both corpora without a database.

## Wiki removal

The one-way migration constructs canonical Plans, verifies required extraction,
then removes Plan-backed Docs, Wiki persistence and obsolete schema fields.
There is no runtime compatibility layer, deferred Wiki release, archive product,
retired-product redirect, or old Plan field alias. Legitimate current Docs page
renames may use DocsAlias. Applied migration history is not rewritten.

Local database coverage uses disposable loopback databases and tests the
discard-versus-preserve behavior and concurrent draft publication. Applying
these migrations to a shared environment is a separate release action.
