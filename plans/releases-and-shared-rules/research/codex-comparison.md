# Codex plan compared with this plan

The user gave Codex the same prompt and pasted its three documents ("Final v0 Release Architecture Sweep", "Shared Rules,
SDK Projects, and the Complete Release Workflow", "Implementation Plan: Unified Engineering Governance, SDK Projects &
Release Management") on 2026-11-15. Each claim was checked against the repositories (evidence.md).

## Claims checked

| Codex claim | Verified? | Note |
| --- | --- | --- |
| App and package versions are 0.x already | Yes | Monorepo `0.0.0`; Community `0.1.0`/`0.2.0`; hosted `0.0.1`. |
| `manifest_version: 1`, "permanent v1 protocol", `manifest-v1` in provisioning policy | Yes | 69 references in the monorepo. |
| Report definition `version` requires a positive integer | Plausible | Classified in Phase 01 before changing. |
| `.agents/rules/unversioned-defaults.md` pins formats at 1 | Yes | Identical in both repositories. |
| `PROJECTS_CLIENT_CONTRACT = 1`, `MIN_SUPPORTED_CLIENT_CONTRACT = 1` | Yes | D03 replaces the mechanism. |
| Release create form placeholder `v1.0.0` | Yes | `releases-view.tsx:120`. |
| Release detail shows PRs and deployments | Yes | Through the Issues' development links, not through the Release. |
| "The current Vercel ignore-build script is already doing useful work" as the current gate | **Outdated** | Production is Netlify, CLI-only, no repository connected. The Vercel script returns ~11-29 and **is** the cause of redeploying dependents. |
| `projects/pin.json` and `vendor/projects-sdk/provenance.json` | Yes | Used as the provenance pattern (D14). |
| "SDK architecture plan describes a pre-launch rule against version fields" | Partly | The rule is `unversioned-defaults.md` (format versions), which is compatible with software versions; it is rewritten, not superseded (guidance/rule-versions.md). |
| Software model has `sdk-library`, `depends-on`, `consumes`, cross-project relations | Yes | `toProject` on relations. |
| Mirrored instruction archive is not delivered | Yes | `guidance-mirrored-not-publishable`. |
| `/v1/` should be recorded, not renamed | Superseded | User approved the cut (D02). |
| GitHub Actions run builds and publication; Sigstore | Not usable now | Actions unreliable (D14). |
| Proposed SDK Projects: Core, Billing, Invoice, Console, Projects, Work, Storage, Communications SDKs | Changed | D10: SDKs live in the Project of what they are a client of; every service gets a Project. |

## Design differences

| Topic | Codex | This plan | Reason |
| --- | --- | --- | --- |
| New tables | ~14 (governance ×4, component, component release, dependency ×3, change record, artifact, deployment, attempt, approval) | 3 new + `Release` extended + 2 applicability fields | Derived facts are not stored (D08). |
| Multi-project rules | `GuidanceAssignment` table, target types org/team/project/repository/software-entity | `applicability.projects`, `applicability.repositories` | The resolver already filters organization artifacts by applicability; a table adds a second selector model. |
| Rule source | Git standards repository canonical; Projects holds metadata | 876 canonical for Efesto; `repository` mode for organizations that want Git | Agents on two machines read 876 live; Console already edits guidance (D13). |
| Rule delivery | Generated snapshots via reviewable PRs | Same, plus a lock file and a header per generated file | Adopted, made concrete. |
| Drift blocks releases | Yes for mandatory standards | Organization setting, default off; Efesto on | 876 records, does not force (D17). |
| Release grouping | Project-level Release containing ComponentReleases | Release = one version of one unit; groups are Goals | Matches GitHub/npm/stores; Goals already group (D07). |
| Change history | `ChangeRecord` with AI provenance and evidence | `ChangeEntry` from changesets, linked to Issue/Execution/PR | Same idea, smaller (D12). |
| Approvals | `ReleaseApproval` table | Fields + activity events | One approval per release and per note view is enough. |
| Deployment attempts | Separate table | `Deployment` rows with `failed` | Fewer joins, same history. |
| Compatibility | Stored records, consumer contract checks | Derived from bills of materials + relations; contract checks are tests | D08, D09. |
| Initial version | Stay `0.0.0` until first publication; don't reset published versions | Same; Community's unreleased `0.1.0` reset to `0.0.0` | Nothing was published. |
| Prerelease names | `0.3.0-rc.1` | `alpha` channel through Changesets pre mode | One prerelease channel is enough for staging. |
| Permissions | 11 capabilities incl. governance.* | 5 release/deploy permissions; guidance keeps its existing `guidance.read/draft/publish` | Reuse. |
| Phase 1 | Verify preferences work end to end | Baseline audit, read-only, including external registrations for `/v0` | Adopted and widened. |
| Split | "Prepare repository extraction" phase | Four stages; products leave first; monorepo becomes platform repo; mirrors for AI tools now | Answers the AI-tool size problem without waiting. |
| Notes | Five views from one record; store limits; style preferences | Same; plus the "bug fixes and improvements" rule and no paid server call | Adopted. |
| Acceptance scenarios A–K | Listed | Kept, each mapped to a phase | Adopted. |

## Things Codex had that this plan adopted

- Five note views from one record and destination-specific limits.
- `channel` on releases.
- Publication permission separate from Issue editing; every transition audited with the verified actor.
- Idempotent publish retries (no duplicate tags or package versions).
- Baseline verification before building on earlier reports.
- "Do not claim adoption when the artifact was built from workspace source" — the bill of materials makes it visible.
- Acceptance scenarios A–K.
