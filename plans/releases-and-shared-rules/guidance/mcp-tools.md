# MCP tool text

Workers copy these strings exactly. Annotations follow the existing constants (`READ_ANNOTATIONS`,
`CREATE_ANNOTATIONS`, `UPDATE_ANNOTATIONS`).

## Removed (Phase 03b)

`development_policy_adopt_v2` is deleted with the policy-1 code path. There is one tracking policy; nothing to adopt.

## Outdated client (Phase 03a, D03)

`clientOutdatedMessage` becomes:

> `${MCP_OUTDATED_CAUSE} This ${who} (version ${clientVersion}) is older than this Projects API supports (minimum ${minClientVersion}). ${MCP_UPDATE_INSTRUCTION}`

`MCP_OUTDATED_CAUSE` and `MCP_UPDATE_INSTRUCTION` keep their current wording.

## Release tools (Phase 06c, 10)

### `release_units_list` (read)

Description: "List the release units of a Project: the applications, services and packages that ship on their own, with their latest released version, version in production and pending changes."

- `projectId`: "Project ID or key."

### `release_status` (read)

Description: "Show what is waiting to ship for one release unit: unreleased change entries, the proposed next version, consumers that are behind, and the latest release and production deployment."

- `projectId`: "Project ID or key."
- `unit`: "Release unit key or package name, for example `@876/billing` or `invoice`."

### `release_prepare` (create)

Description: "Create a draft Release for one unit from its unreleased change entries. Proposes the version from the entries (patch, or minor when an entry is breaking). Does not tag, publish or deploy. Requires releases.manage."

- `projectId`, `unit` as above.
- `version`: "Optional explicit version, `0.x.y` or `0.x.y-alpha.n`. Omit to accept the proposal."
- `channel`: "alpha, beta or stable. Defaults to stable for a version without a prerelease part."
- `goalId`: "Optional Goal that groups this release with others in a coordinated change."

### `release_get` (read)

Description: "Read one Release: version, status, commit, tag, change entries, bill of materials, notes, approvals and deployments."

- `releaseId`: "Release ID."

### `release_update` (update)

Description: "Move a Release through draft, candidate, released or withdrawn, or record its commit, tag, artifact and bill of materials. The CLI calls this; agents rarely need it. Publishing (released) requires releases.publish."

- `releaseId`, `expectedRevision`: "Revision you read; a stale value is rejected."
- `status`, `commitSha`, `tag`, `artifact`, `billOfMaterials`, `standardsSnapshot`: "Fields to set. A released Release only accepts status withdrawn."

### `release_notes_context` (read)

Description: "Everything needed to draft the notes of one Release: its change entries with linked Issues, Reports and Decisions, verification evidence, bill of materials changes, previous notes and the organization's note settings. Read the projects/release-notes guidance before drafting."

- `releaseId`: "Release ID."
- `views`: "Which views to return inputs for: changelog, internal, public, upgrade, store. Defaults to all."

### `release_notes_update` (update)

Description: "Save drafted notes for one or more views of a Release. Each view stays a draft until approved when the organization requires approval. Store text is checked against each store's length limit."

- `releaseId`, `expectedRevision`.
- `notes`: "Object keyed by view (changelog, internal, public, upgrade, store). Store text is keyed by locale and store (apple, google)."
- `genericStoreText`: "Set true only when no change entry is user-visible and the store text is the organization's generic line."

### `deployment_record` (create)

Description: "Record a deployment of a Release to an environment, or its result. The eight76 deploy command calls this for you. Production needs deployments.promote."

- `releaseId`, `environment` (preview | staging | production), `edition` (community | cloud | none), `provider` (netlify | vercel | other), `providerDeployId`, `url`, `status` (started | succeeded | failed | rolled-back), `replacesDeploymentId`.

## Errors (codes and messages)

| Code | Message |
| --- | --- |
| `projects/release-version-taken` | "Version {version} of {unit} already exists. Released versions never change; prepare the next version instead." |
| `projects/release-version-invalid` | "Version {version} is not a 0.x.y version. Every unit stays below 1.0.0 until a Decision says otherwise." |
| `projects/release-immutable` | "Release {unit} {version} is released and cannot change. Withdraw it or release a new version." |
| `projects/release-not-candidate` | "Release {unit} {version} is {status}. Only a candidate can be published." |
| `projects/release-standards-check-required` | "This organization requires a clean shared-rules check before publishing. Run `eight76 guidance check` in {repository} and fix what it reports." |
| `projects/deployment-not-released` | "Only a released Release can be deployed to production. {unit} {version} is {status}." |
| `projects/store-text-too-long` | "{store} text for {locale} is {length} characters; the limit is {limit}." |
| `projects/release-unit-not-found` | "No release unit {unit} in this Project. List units with release_units_list." |

## Guidance (Phase 14)

`guidance_resolve` result lines for shared rules keep the existing format and add the source: "{name} (shared, revision {n})".

## Added by the feature review (D19)

### `change_entry_create` (create) — Phase 06c
Description: "Record one change for a release unit when you changed its shipped behaviour and cannot add a changeset file (for example, working without a checkout). One line a user of that unit would understand; no Issue keys or paths."
- `projectId`, `unit`.
- `summary`: "One line describing the effect for a user of this unit."
- `bump`: "patch, or minor for a breaking change."
- `category`: "added, changed, deprecated, removed, fixed or security."
- `userVisible`: "True when people using the product would notice it."
- `breaking`, `migration`: "For a breaking change, what users must do."
- `issueId`, `executionId`, `pullRequestUrl`: "Links to the work that made the change."

### Missing-changeset notice — Phase 06c
Appended to `docs_check` and `session_end` results when changed paths fall inside a release unit's `sourcePath` and no changeset or change entry names that unit:
> "Release note missing: you changed {unit} ({n} files) without a changeset. Add one with `pnpm changeset`, or call change_entry_create. Skip this for tests, docs or refactors with no visible effect."

### `guidance_resolve` release-state line — Phase 06c
One line, only when at least one applies to the resolved Project: "Releases: {unit} {version} is a candidate awaiting publish; deploy freeze until {date} ({reason}); adopt {producer} {version} ({issue key})." Omit clauses that do not apply. Never more than one line.

### `deployment_rollback` (update) — Phase 06c
Description: "Roll an environment back to the previous released version of a unit by redeploying that release's artifact. Records a new deployment, marks the current one rolled back, and never rebuilds. The eight76 deploy rollback command calls this. Requires deployments.promote."
- `projectId`, `unit`, `environment`.
- `toVersion`: "Optional earlier released version; defaults to the one before the current."
- `reason`: "Why you are rolling back; recorded on the deployment."
- `withdraw`: "True to also mark the current release withdrawn."

### `release_impact` (read) — Phase 06c
Description: "Who is affected if this unit changes: direct and transitive consumers, the version each runs in production, and whether each builds from workspace source or a pinned version. Use before a breaking change; set createGoal to open a coordinated Goal with one Issue per consumer, producer first."
- `projectId`, `unit`.
- `createGoal`: "Create the coordinated Goal and consumer Issues. Requires releases.manage."

### `release_compare` (read) — Phase 06c
Description: "What differs between two releases of a unit, or between the versions in two environments: change entries, breaking changes, migrations and package versions."
- `projectId`, `unit`.
- `from`, `to`: "Versions, or environment names (staging, production)."

### `release_status` and `release_get` readiness block — Phase 06d
Field `readiness` (`ready | advisories | blocked`) with items, each `{ check, state, detail }`. Checks and their labels:
`changes` "Unreleased changes", `issues` "Linked Issues open", `verification` "Checks on the candidate commit",
`findings` "Open review findings", `docs` "Documentation gaps on changed paths", `standards` "Shared rules check",
`notes` "Notes awaiting approval", `migrations` "Migrations in this release", `freeze` "Deploy freeze".

### Notes validator warnings — Phase 10
`release_notes_update` returns `warnings[]`, each `{ view, locale?, code, message }`:
| Code | Message |
| --- | --- |
| `notes/claims-shipped` | "This text says it is live, but {unit} {version} has no succeeded production deployment. Write 'in this release' instead." |
| `notes/internal-reference` | "Public text contains an internal reference ({match}). Remove Issue keys, paths and internal names." |
| `notes/no-entry` | "This bullet does not match any change entry in this release. Remove it or record the change." |
| `notes/vague-entry` | "Change entry '{summary}' is too vague for readers. Say what changed for the user." |
With `releases.notes.lintMode = block`, these are refused with error `projects/release-notes-invalid` ("The notes have {n} problems; see warnings.").

### Errors (additions)
| Code | Message |
| --- | --- |
| `projects/deploy-freeze` | "Production deploys are frozen for {scope} until {until}: {reason}. Wait, or ask someone with deployments.promote to override with a reason." |
| `projects/rollback-target-missing` | "No earlier released version of {unit} was deployed to {environment}; nothing to roll back to." |
| `projects/release-local-dependency` | "{unit} depends on {package} through {spec}, a path outside this repository. Releases must use workspace or registry versions." |

### Delivery and shipped reports — Phases 08, 18
`report_shipped` (read): "What reached production in a date range across Projects: releases with their user-visible changes and approved public highlights. Use for 'what did customers get this month'." Params `from`, `to`, `projectIds?`, `edition?`.
`report_delivery` (read): "Delivery metrics from recorded deployments: deployment frequency, lead time from merge to production, change failure rate and time to restore, by Project or unit and date range." Params `from`, `to`, `projectId?`, `unit?`.
