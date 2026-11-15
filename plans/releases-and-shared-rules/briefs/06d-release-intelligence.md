# Phase 06d: readiness, impact, compare, adoption, shipped state, freeze

**Worker:** Codex Sol high. **Branch:** `feature/releases-and-shared-rules` after 06b. Read `00-shared-rules.md` first.
Decision D19 (ideas I1, I34, I21, I22, I19, I20, I5, I50, I37, I46). Text: `guidance/mcp-tools.md` § "Added by the
feature review", `guidance/ui-copy.md` (labels only; UI is Phase 08).

All of this is **derived** from existing records unless a new field is named. Every check is advisory unless an
organization preference makes it blocking (D17).

## Read first

The services 06a added (`release-units`, `releases`, `change-entries`, `deployments`), `apps/api/src/modules/docs/docs.gaps.ts`,
`apps/api/src/modules/reviews/` (findings, `reviews.escaped.ts`), Verification records (find the module), 
`apps/api/src/modules/delivery/delivery.decision-references.ts`, `apps/api/src/modules/issues/` service, the automation
module (`apps/api/src/modules/automation/`), `sdk/src/preferences/catalog.ts`.

## 1. Readiness (I1, I34)

`readiness(releaseId)` returns `{ state: ready | advisories | blocked, items[] }` with the checks and labels listed in
`mcp-tools.md`. Sources: unreleased entries; Issues linked to the release's entries that are not completed; Verification
records on the candidate commit (failed = item); open review findings on those Issues; `docs.gaps` over the paths changed
by the entries' commits (call the existing gap function with those paths); the latest standards-check Verification
(Phase 15; "Not checked" until then); note views not approved when approval is required; migration files (07 stores
them on `Release.artifact.migrations`); an active deploy freeze. Preference `releases.readinessChecks` (organization,
enforced, default `[]`): the check keys that block the `released` transition (`projects/release-not-ready`, message
"{n} readiness checks block this release: {labels}."). Included in `GET …/status`, `GET /releases/:id`.

## 2. Impact (I22) and coordinated Goal (D11)

`impact(unit)`: walk `uses`/`consumes` relations transitively (cycle-safe, any Project the caller can read); for each
consumer: Project, unit, depth, production version (latest succeeded production Deployment), whether its bill of
materials lists this package from `workspace` or `registry`. `POST /release-units/:unitId/impact/goal` (releases.manage)
creates a Goal "Coordinated change: {unit}" in the producer's Project and one Issue per consumer unit in its own
Project, ordered producer first (topological; record the order in each Issue description as "Step {n} of {m}").

## 3. Compare (I19)

`compare(unit, from, to)`: `from`/`to` are versions or environment names (resolved to the deployed version). Returns
entries between them, breaking entries, migrations, and bill-of-materials differences (added, removed, version changed).

## 4. Adoption Issues (I21, D10)

Preference `releases.adoptionIssues` (organization, advisory, default `off`; values `off | open`). When `open`, on a
`released` transition of a unit: for each **direct** consumer unit, find the open Issue with external key
`adopt:{consumerUnitId}:{producerUnitId}`; create it if missing ("Adopt {package} {version}" in the consumer's Project,
description = the changelog lines since the version the consumer runs) or update its title, target version and append
the new lines. When a consumer release's bill of materials contains the producer at that version or newer, complete the
Issue with a comment "Adopted in {consumer} {version}." Find how external keys are stored on Issues (search `externalKey`
or `sourceRef`); reuse it.

## 5. Shipped state (I50, I37)

`shippedState(issueId)`: Issue → change entries (`issueId`) → their Release → Deployments: `waiting` (no release),
`staging` (released or candidate with a succeeded staging deployment), `shipped` (`{unit, version, at}` of the first
succeeded production deployment). Expose on the Issue read (`shipped` field), in `issue_get` formatting, and in the
docs Why/What changed responses (find `docs.why.ts` and the What changed service) per Run/Issue.
Preference `releases.issueStateOnProduction` (Project, advisory, default unset): a workflow-state key; when set, a
succeeded production deployment moves the release's linked Issues that are in a completed category to that state.

## 6. Freeze (I20)

Preference `releases.deployFreeze` (organization or Project, enforced): `{ mode: off | warn | block, until, reason }`,
default `{ mode: 'off' }`. Production Deployments check it: `warn` returns a warning field; `block` refuses with
`projects/deploy-freeze` unless the request carries `overrideReason` and the caller has `deployments.promote` (audited).

## 7. Decision on approval (I5)

`PATCH /releases/:id` with status `released` accepts optional `decisionId` and `waiverNote`. Add `release` as a target
type of Decision references (`delivery.decision-references.ts`) and record the reference; store `waiverNote` on the
activity event. `decision_impact_get` lists Releases that cite the Decision.

## 8. Shipped report (I46)

`GET /organizations/:organizationId/releases/shipped?from&to&edition&projectIds` → Releases whose first succeeded
production Deployment falls in the window, grouped by Project, with user-visible entries and approved public
highlights only. CSV/Markdown through the existing exports module.

## Tests

One test per section, including: readiness blocking by preference; impact with a transitive chain across two Projects
and a cycle; adoption Issue created once, updated on a second release, completed on adoption; shipped states; freeze
warn/block/override; decision reference; shipped window boundaries.
