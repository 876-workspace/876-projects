# Progressive documentation for Projects work

Docs owns maintained Project documentation and canonical Plans. Software Entities
describe durable capabilities; Issues define changes; Runs and Execution Reports
record implementation work. Those records link to Docs without replacing its
maintained content.

## Storage and revisions

Pages belong to a tenant and Project and contain ordered sections. Sections have
an explicit owner, including authored prose and generated reference. Draft
revisions snapshot proposed sections; publication applies them to live sections
and appends publication history. Tenant and Project constraints apply throughout.

Draft creation and publication serialize on the page. Only one draft per page
and Run is created through the repository. Publication verifies snapshots
against current section versions under that lock. Competing publication leaves
stale drafts available for repair rather than overwriting newer work.

Plans use Docs pages and revisions, with their own status, associations and
supersession lineage. Issue Plans retain canonical revision and Run-pinning
semantics. Temporary local delivery reports are review artifacts, not the
maintained documentation store.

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
stay explicitly unmeasured. Full replays seed the target database and
must run on a disposable loopback database, never a shared environment;
`--validate-only` checks both corpora without a database.

## Wiki removal

Wiki is removed without content transfer. The cutover drops Wiki tables and
deletes Docs copies marked with a Wiki source, including imported Plans. It
clears references to discarded records while preserving native Docs content,
history, pins and adoptions. Wiki compatibility readers are removed.

The cutover SQL runs in an explicit transaction. Follow-up cleanup supports
databases that already applied the earlier cutover. That earlier SQL removed
origin markers while retaining some imported Plans and cleared native pins;
those lost distinctions and references cannot be reconstructed safely by SQL.
The cleanup does not guess which unmarked records to delete.

Local database coverage uses disposable loopback databases and tests the
discard-versus-preserve behavior and concurrent draft publication. Applying
these migrations to a shared environment is a separate release action.
