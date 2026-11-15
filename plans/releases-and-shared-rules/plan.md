# Versions, releases, shared rules and the monorepo split

|              |                                                                                                                                                                                                            |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status       | Approved in principle (user, 2026-11-15: "Yes" to `/v0/`, Changesets, the SDK Project rule and tag-only production deploys). Briefs written; nothing launched.                                             |
| Base         | Community `main` at `2d782b98`. Monorepo `main` at `7fe06f2e3` (another agent is on `fix/portal-author-config`).                                                                                           |
| Branches     | Community: `feature/releases-and-shared-rules`. Monorepo: `feat/releases-and-shared-rules`. This plan was written on `plan/release-management` in the worktree `/root/projects/876-projects-release-plan`. |
| Editions     | Projects Community (this repository) and Projects Cloud (876 monorepo: `apps/projects`, `packages/projects-*`, Console).                                                                                   |
| Pilot        | Invoice and Console, and the 16–17 `@876/*` packages they import.                                                                                                                                          |
| Rule         | Everything is v0. No v1, no v2, no compatibility shims, no version ladders (D01).                                                                                                                          |
| Orchestrator | The Claude Code session that wrote this plan (Opus 5.5, high). Writes all agent-facing text (`guidance/`), reviews every report, commits each accepted phase.                                              |
| Comparison   | The Codex plan for the same prompt is compared item by item in [research/codex-comparison.md](research/codex-comparison.md). §2 has the summary.                                                           |

```
plans/releases-and-shared-rules/
├── plan.md        ← this file: what, why, architecture, phases
├── runbook.md     ← who runs what, order, lanes on both servers, launch prompts, review, status
├── decisions/     ← D01–D18
├── guidance/      ← every agent-facing and rule text, written by the orchestrator
├── briefs/        ← 00-shared-rules.md, one brief per phase (index + children where split)
├── research/      ← codex-comparison.md, evidence.md
└── reports/       ← <brief stem>-report.md, written by workers
```

---

## 1. What the user asked for

1. A release process for 876 Projects Community and Cloud and for the products 876 Projects manages: versions, releases,
   changelogs, release notes, patch notes, store "What's New" text, internal release logs written mostly by AI.
2. **Control.** A change to one SDK or one app must not redeploy apps that nobody chose to release. Merging to `main`
   is not releasing.
3. Start with **Invoice and Console and their dependencies**: make versions, compatibility, changelogs and deployments
   visible in Projects before splitting the monorepo.
4. **Everything v0.** One last sweep so that every manifest, provisioning format and contract is version 0.
5. **Shared rules.** Organizations add rules, preferences, agent Markdown files and skills that apply to one or many
   Projects, so split repositories never drift. Confirm what is already implemented.
6. **SDKs as Projects.** Decide whether SDKs (and services like Work) become their own Projects, and set them up.
7. **How the split will go**: a recommended order and method, working across several machines. Not done in this
   implementation.
8. Projects stays the surface: project management, documentation and delivery records. It does not become CI, a
   registry or a host.

## 2. Findings that change the picture (verified 2026-11-15)

Full evidence with paths: [research/evidence.md](research/evidence.md).

| Finding                                                                                                                                                                                                                                                                                                                                                                                             | Consequence                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Netlify production has no repository connected.** Deploys run from a developer machine with the Netlify CLI (`docs/deployment/netlify.md` in both repositories). A production deploy costs 15 of the plan's 300 monthly credits.                                                                                                                                                                  | My first answer said Netlify builds every site on every push. That was wrong. Nothing auto-deploys today.                                                                |
| **Vercel is git-connected and returns around 2026-11-29.** Every app has `ignoreCommand: node ../../scripts/vercel-ignore-build.mjs <app>`. The script deploys an app whenever it **or any workspace it depends on** changes, on purpose ("a change there must redeploy every dependent or production silently serves stale code").                                                                 | This is the cause of "an SDK change redeployed apps nobody touched". It comes back when Vercel resumes unless production promotion is separated from merging (D04, D15). |
| `workspace:*` links every app to the current source of every package.                                                                                                                                                                                                                                                                                                                               | Inside the monorepo, "Console stays on Billing SDK 0.3.0" is only true if Console is not rebuilt. The release record must store what each build contained (D09).         |
| No tags exist in either repository. No `@876/*` package is on npm. All monorepo packages are `0.0.0`; Community packages say `0.1.0` (MCP `0.2.0`) without ever having been released.                                                                                                                                                                                                               | Nothing has been released. The first real release of every unit is `0.1.0` (D05).                                                                                        |
| Cloud already adopts Community by pin: `projects/pin.json` and `vendor/projects-sdk/provenance.json` record the source commit and the SDK tarball's sha256.                                                                                                                                                                                                                                         | The adoption model in §5 already works for one pair. It generalises.                                                                                                     |
| `Release` exists in Community: per Project, `name`, `status` planned/released/archived, dates, Issues. The detail page shows pull requests and deployments **from the Issues' development links**. The create form suggests `v1.0.0`.                                                                                                                                                               | Extend it (D07). The placeholder breaks the v0 rule.                                                                                                                     |
| Software map: kinds `application`, `service`, `package`; profile `sdk-library`; binding kinds `package` and `deployment-unit`; relations may target another Project (`toProject`).                                                                                                                                                                                                                  | Units and cross-Project dependencies need no new catalog (D07, D10).                                                                                                     |
| 876 Projects has five Projects: Projects Cloud, 876 Console, 876 Invoice, Projects Community, Triage. **No repositories are registered.** There is no Core, Billing, Work or SDK Project.                                                                                                                                                                                                           | Phase 02 creates them (D10).                                                                                                                                             |
| **Rules have already drifted.** Of 61 rule and skill files that exist in both repositories' `.agents/`, 37 differ. 33 exist only in the monorepo.                                                                                                                                                                                                                                                   | Shared rules are not a future risk; they are broken now. They are a first-wave phase, in parallel with the release work (D13).                                           |
| Shared rules in Projects: preferences (organization → team → project → user, locks), guidance kinds `rule` and `skill` at system/organization/team/**one**-project scope, `eight76 guidance import-repo` archives repository files as `mirrored`, which are never delivered.                                                                                                                        | Partly implemented. Missing: several chosen Projects, delivery into repositories, drift detection (§7).                                                                  |
| The monorepo already decided **two kinds of SDK** (`plans/product-sdks-and-operator-scope/decisions/D01`): a capability SDK is the client of one service (`@876/billing`, `@876/work`); a product SDK is the client of one product's API (`@876/invoice`, `@876/console`).                                                                                                                          | The SDK-to-Project rule follows that decision (D10).                                                                                                                     |
| Not v0 today (§9): `/v1/` everywhere, `manifest_version: 1` (Core, mirrored here), `PROJECTS_CLIENT_CONTRACT = 1`, `development_policy_adopt_v2`, delivery `policyVersion 1 \| 2` and `scopeVersion ≥ 2`, `RunFinalizationSnapshotV1`, `AttachmentCursorV1`, two `-v2` docs, flags `crm_v2` and `console_search_bar_v2`, the `unversioned-defaults` rule ("pinned at 1"), the `v1.0.0` placeholder. | Phases 03–05.                                                                                                                                                            |
| GitHub Actions are unreliable in these repositories (merge-as-you-go memory).                                                                                                                                                                                                                                                                                                                       | Release and deploy commands run on our machines through the CLI and the daemon, not as Actions (D14). npm provenance (which needs a CI OIDC token) comes later.          |

### Codex plan versus this plan, in short

Codex and this plan agree on the shape: extend Releases, Changesets, separate merge/build/release/deploy, immutable
artifacts with a dependency snapshot, Keep a Changelog, store limits, SDKs as first-class, shared rules on several
Projects, v0 contract versus `0.x.y` package version versus revision counters, history not rewritten.

Where this plan differs, and why (detail in the comparison file):

1. **Deployment facts.** Codex treats the Vercel ignore script as the current gate. Production is on Netlify with no
   repository connected; the Vercel script returns on 11-29 and is the cause of the redeploys. Its "deploy every
   dependent" rule must change, not be kept.
2. **Fewer records.** Codex adds about fourteen tables (GuidanceAssignment, GovernanceSource, GovernanceSnapshot,
   GovernanceCompliance, ReleasableComponent, ComponentRelease, ComponentDependency, ReleaseDependencySnapshot,
   DependencyAdoption, ChangeRecord, ReleaseArtifact, Deployment, DeploymentAttempt, ReleaseApproval). This plan adds
   three (`ReleaseUnit`, `ChangeEntry`, `Deployment`) and extends `Release` and guidance applicability. Compatibility,
   adoption and drift are **derived**, approvals are fields plus events, compliance evidence is the existing
   Verification record (D08, D13).
3. **SDK Projects follow ownership, not packaging.** Codex gives Billing SDK, Core SDK, Invoice SDK and Console SDK
   their own Projects. A capability SDK changes together with its service (a new column means migration, API and SDK
   in one change), and a product SDK is part of its product (monorepo D01). Splitting them into separate Projects
   would split every feature into two Issues. This plan puts each SDK in the Project of what it is a client of, as its
   own release unit with its own versions, changelog and consumers, and gives a Project to every **service** (Work
   included) and to the shared UI library (D10).
4. **No CI dependency.** Codex runs builds and publishing in GitHub Actions and Sigstore. Actions are unreliable here;
   the release command runs locally or in the daemon, and provenance is the recorded sha256 (the existing
   `provenance.json` pattern) until CI works (D14).
5. **`/v1/` is cut, not just recorded.** Codex records it as a later decision. The user approved the cut (D02),
   including the external registrations (webhook and OAuth callback URLs) that Codex does not list.
6. **Client compatibility uses the package version.** Codex says "reconcile" `PROJECTS_CLIENT_CONTRACT`. Pinning it to
   0 forever would disable the outdated-client check, so the integer goes and the check compares the client's
   `0.x.y` against the API's minimum (D03).
7. **Shared rules are authored once in 876 and written into repositories as generated files with a lock.** Codex
   prefers a Git standards repository with Projects holding metadata. Both are supported through the existing
   `sourceMode`; 876's own organization uses Projects as the source because agents on several machines read it live
   (D13).
8. **Gates default off.** Codex makes standards drift block releases. 876 records and never forces a workflow; an
   organization turns blocking on. Efesto's organization turns it on (D13, D17).
9. **Breaking service changes in v0** ship as one coordinated group in one window (D11). Codex says the same in
   substance; this plan names the record (a Goal) and how Projects finds the consumers.
10. **What is adopted from Codex:** the five note views generated from one record, `channel` on releases, explicit
    publication permission separate from Issue editing, idempotent publish retries, a baseline verification phase
    before building, and acceptance scenarios A–K (kept in §12).

---

## 3. What a release is, end to end

A release turns a commit into a **named, immutable, documented thing that people can install or use**. Every step and
who does it:

| #   | Step               | What happens                                                                                                                                    | Recorded in Projects as                                           |
| --- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| 1   | Change             | Work on an Issue in the Project that owns the code. The PR carries a **changeset**: which units, how big (patch/minor), one user-readable line. | Issue, Execution, Report, development link, `ChangeEntry` (draft) |
| 2   | Merge              | PR merges to `main`. `main` deploys to preview/staging only.                                                                                    | `ChangeEntry` becomes _unreleased_ for its unit                   |
| 3   | Decide             | Someone (or a scheduled train) says "release Invoice now". Projects proposes the version from pending changesets.                               | `Release` status `draft`                                          |
| 4   | Candidate          | `changeset version` for the chosen units only; contents frozen to a commit; notes drafted.                                                      | `Release` `candidate`, `commitSha`, notes                         |
| 5   | Build once         | The candidate is built once. The bill of materials (every package version and commit inside it) is computed from the lockfile.                  | `Release.billOfMaterials`, artifact digest                        |
| 6   | Verify             | Tests on the candidate, smoke checks on staging. Evidence, not claims.                                                                          | Verification records                                              |
| 7   | Approve            | When the unit's policy asks for it.                                                                                                             | `Release.approvedBy/At`, event                                    |
| 8   | Tag and publish    | Tag `<unit>@<version>`; GitHub Release with public notes; npm publish for public packages; tarball + sha256 for private ones.                   | `Release` `released`, `tag`, `publishedAt`                        |
| 9   | Deploy             | The **same artifact** goes to production: Netlify CLI `--prod` from the tag, or the Vercel production branch moved to the tag.                  | `Deployment` per environment and edition                          |
| 10  | Announce           | Changelog, internal release log, public notes, in-app "What's new", store text.                                                                 | Notes on the `Release`                                            |
| 11  | Watch, roll back   | Health after deploy. Rollback redeploys the previous release's artifact; it never rebuilds.                                                     | `Deployment` with `replacesDeploymentId`                          |
| 12  | Support and retire | Supported versions, deprecation notices, security advisories, end of life.                                                                      | `Release` `withdrawn`, advisory link                              |

Publishing and deploying are separate: an SDK release publishes and never deploys; an app release deploys and may
publish nothing; a service release does both (deploy the API, publish its SDK).

### Merge is not release (D04)

```
feature branch ──PR──▶ main ──automatic──▶ preview / staging (alpha builds)
                         │
                         └─ release decision ─▶ tag invoice@0.4.0 ─▶ build once ─▶ staging ─▶ production
                                                   └─ hotfix: branch from the tag ─▶ invoice@0.4.1, cherry-pick to main
```

- Trunk-based development. Short-lived branches, merged often. `main` is always releasable and never a release.
- Production deploys only from a release tag. If a later commit on `main` is not ready, the release is cut from the
  earlier commit (the tag points there), or from a `release/<unit>-0.4` branch for a hotfix.
- Each unit has its own cadence. A **release train** (a scheduled cut of every unit with pending changes) is optional
  per Project.
- Feature flags (owned by Core) let unfinished work merge without being exposed. Projects links flags; it does not
  own them.

### Why apps redeployed, and the fix (D04, D15)

| Event                       | Today (Vercel, from 11-29)           | After this plan                                                      |
| --------------------------- | ------------------------------------ | -------------------------------------------------------------------- |
| Only Console source changes | Console deploys to production        | Console preview deploys; production waits for a Console release      |
| `@876/core` changes         | Every app deploys to production      | Every dependent app is **tested**; nothing deploys to production     |
| Billing SDK change merged   | Invoice, Console, Billing API deploy | Billing staging deploys; Invoice and Console show "update available" |
| Invoice release approved    | (no such event)                      | Only Invoice's tagged artifact deploys                               |
| Docs or rules change        | Skipped (script filters prose)       | Skipped; rule changes may trigger a standards check, never a deploy  |

The mechanism: each Vercel project's **production branch** becomes `release/<app>`, which only the release command
moves (fast-forward to the tag commit). Pushes to `main` produce preview deployments. The ignore script keeps its
dependency-graph logic for previews. On Netlify the release command runs `netlify deploy --prod` from a clean checkout
of the tag. Both paths call `eight76 deploy record` so Projects stores the deployment.

## 4. Versions (D01, D05)

Four different things are called "version". Only the first two are versions.

| Thing            | Example                                                    | Rule                                                                                                    |
| ---------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Software version | `@876/billing@0.3.1`, Invoice `0.4.0`                      | SemVer `0.MINOR.PATCH`. Minor = breaking. Patch = everything else. `1.0.0` only by a recorded Decision. |
| Contract version | `manifest_version`, HTTP prefix `/v0/`                     | `0`. One shape. A change is a clean cut with a data migration; no dual readers.                         |
| Revision counter | Decision revision 3, guidance counter, layout `version: 1` | Counts edits to one record. Not a version. Unchanged.                                                   |
| Migration order  | Prisma migration folder names                              | History. Never rewritten.                                                                               |

**Before the first production release.** Every unit stays at `0.0.0` (Community packages are reset from `0.1.0`/`0.2.0`;
nothing was ever tagged or published). Changesets accumulate from now on. Staging builds are prereleases
(`0.1.0-alpha.0`, `0.1.0-alpha.1`, … through Changesets prerelease mode). The **first production release of every unit
is `0.1.0`**. Its notes are an _initial release_ summary, written from the accumulated entries grouped by capability,
not a list of every change since the beginning. After that, every release lists its own changes.

Every deployable gets a version, not only packages. The app version is what "About" shows, what release notes name
and what a store build would carry. If 876 ships a mobile or desktop app, the store also needs a monotonic **build
number** (iOS `CFBundleVersion`, Android `versionCode`), which `Release.buildNumber` holds.

## 5. Units, SDKs and Projects (D07, D10)

**Three things, kept separate:**

- A **Project** holds work: Issues, Goals, Plans, Decisions, docs, releases.
- A **Software entity** describes what exists (application, service, package, …), on the Software map.
- A **release unit** is a Software entity that ships on its own: it has a `ReleaseUnit` row (package name, repository,
  path, distribution, tag prefix). It belongs to exactly one Project. A Project may have several.

A repository is a location, not an identity. When code moves to another repository, the unit's `repositoryId` and
`sourcePath` change; its Project, history, releases and consumers do not.

### Which Projects (D10)

Rule: **every service, product and shared library that ships on its own gets a Project. An SDK lives in the Project of
the thing it is a client of**, as its own release unit with its own version line, changelog and consumer list. A
change that widens a table touches the migration, the API and the SDK in one Issue in one Project and produces two
releases (the service deploys, the SDK publishes). Consumers adopt the SDK in their own Projects.

| Project (key)                | Release units                                                                                                                         | Status |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 876 Core (`CORE`)            | Core API (`apps/api`); packages `@876/core`, `@876/account`, `@876/platform`, `@876/server`, `@876/telemetry`, `@876/data-protection` | New    |
| 876 Billing (`BILL`)         | Billing API, Billing worker; `@876/billing`                                                                                           | New    |
| 876 Documents (`DOC`)        | Documents API; `@876/documents`                                                                                                       | New    |
| 876 Work (`WORK`)            | Work API; `@876/work`; `@876/work-widget`                                                                                             | New    |
| 876 Time (`TIME`)            | Time API; `@876/time`                                                                                                                 | New    |
| 876 CRM (`CRM`)              | CRM API; `@876/crm`                                                                                                                   | New    |
| 876 Communications (`COMM`)  | Communications API; `@876/communications`                                                                                             | New    |
| 876 Storage (`STOR`)         | Storage API (FastAPI); `@876/storage`                                                                                                 | New    |
| 876 Widgets (`WID`)          | Widgets API; `@876/widgets`                                                                                                           | New    |
| 876 Personalization (`PERS`) | Personalization API; `@876/personalization`                                                                                           | New    |
| 876 UI (`UI`)                | `@876/ui` (design system)                                                                                                             | New    |
| 876 Invoice (`INV`)          | Invoice app; `@876/invoice` (product SDK)                                                                                             | Exists |
| 876 Console (`CONS`)         | Console app; `@876/console` (product SDK)                                                                                             | Exists |
| 876 Enterprise (`ENT`)       | Enterprise app                                                                                                                        | New    |
| 876 Account (`ACCT`)         | The `apps/876` site (name confirmed in Phase 02 from its metadata)                                                                    | New    |
| Projects Community (`PROJ`)  | Projects web, Projects API, `@876/projects` SDK, `@876/projects-mcp`, `@876/agent-runtime` CLI                                        | Exists |
| Projects Cloud (`CLOUD`)     | Projects Cloud host (`apps/projects`); `@876/projects-hosted` and the `projects-*` packages                                           | Exists |

Every unit gets Software entities (`application`/`service`/`package`, profile `sdk-library` for SDKs) with `package` and
`deployment-unit` bindings, and `uses`/`consumes` relations across Projects (`toProject`). Both repositories are
registered. Phase 02 does this with the API, not by hand.

**A finding to fix before any split:** `@876/ui` depends on `@876/crm`, `@876/time`, `@876/work` and
`@876/communications`. A design system that imports domain SDKs ties every app to every domain. Phase 01 records it;
the fix is its own Issue in UI.

### How an SDK change travels (worked example)

Billing adds a `dueReminderAt` column and exposes it.

1. Issue in **BILL**. One PR: migration, API, `@876/billing` type and method. Changeset: `billing-api: patch`,
   `@876/billing: patch` (additive).
2. Merge → Billing staging deploys. Invoice and Console are **tested** (they depend on `@876/billing`), not deployed.
3. Release Billing API `0.3.1` (deploy) and `@876/billing` `0.3.1` (tag, tarball, later npm).
4. Projects shows Invoice and Console "`@876/billing` 0.3.1 available" and opens an adoption Issue in each, with the
   changelog lines (D10).
5. Invoice takes the Issue, uses the field, releases Invoice `0.4.0`. Its bill of materials says `@876/billing 0.3.1`.
6. Console does nothing. Its production deployment still runs the artifact whose bill of materials says `0.3.0`.
   Projects shows Console as "one patch behind; no known incompatibility".

Inside the monorepo, Console's _next_ build would include 0.3.1 automatically (`workspace:*`). That is why the bill of
materials is computed per build and shown, rather than assumed. After a package leaves the monorepo, consumers pin
exact versions and Renovate opens the adoption PR.

If the Billing change had been **breaking** (a renamed field), the running API would break Invoice and Console the
moment it deploys, whatever their release state. During v0 that ships as a coordinated group (D11): a Goal holding the
Billing release and every consumer release Projects finds through `consumes` relations and bills of materials,
deployed in one window, producer first.

## 6. Release notes (D12)

One source, several views. A **change entry** (`ChangeEntry`) is written once, from the changeset and the PR, with
links to its Issue, Execution, Report and Decisions. Every document below is generated from entries and then edited.

| View                     | Reader                    | Form                                                                                                                                                                                                  | Default approval                    |
| ------------------------ | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| **Changelog**            | Developers, integrators   | `CHANGELOG.md` per unit, Keep a Changelog: Unreleased, then each version with date; Added, Changed, Deprecated, Removed, Fixed, Security. Entries link the PR. Breaking changes have migration steps. | None (generated)                    |
| **Internal release log** | Team, support, agents     | What shipped and why, linked Issues/Plans/Decisions, verification observed, risks, rollout and rollback notes, known issues, bill of materials diff.                                                  | None                                |
| **Public release notes** | Users, customers          | Headline, highlights with the user benefit, New, Improved, Fixed, Known issues, Action required. Plain language. No internal names, Issue keys or paths.                                              | Organization setting                |
| **Upgrade notes**        | Integrators, self-hosters | Breaking changes, migrations to run, configuration changes, in order.                                                                                                                                 | With public notes                   |
| **Store text**           | App store users           | Apple "What's New in This Version": up to 4,000 characters, per locale, required for each update. Google Play: up to 500 characters per language. 2–4 bullets a user would notice.                    | Organization setting                |
| **Security advisory**    | Affected integrators      | GitHub Security Advisory: affected and fixed versions, severity, workaround.                                                                                                                          | Always a person; never AI-published |

**Patch notes** (the games word) are the long form of public notes: every fix listed. Most software publishes
highlights plus a link to the full changelog; Projects produces both from the same entries.

**"Bug fixes and performance improvements."** Big apps use it for releases with nothing visible. Rule: when the
internal log has a user-visible entry, the store text names it. The generic line is allowed only when no entry is
user-visible, and the release records that it was chosen on purpose.

**How AI writes them.** The agent finishing an Issue writes the changeset line (facts, one line). At release time
`release_notes_context` returns the entries, linked records, the unit's previous notes and the organization's
note preferences (style, locales, sections). The calling agent drafts each view and saves it with
`release_notes_update`. The server makes no paid model call (same pattern as `brief_context`); Cloud may add a
server-side drafter later. AI never states a fix that has no verified entry, never invents a performance claim, and
never says "shipped" before a production `Deployment` exists. Guidance text: [guidance/release-notes.md](guidance/release-notes.md).

## 7. Shared rules, preferences and skills across Projects and repositories (D13)

### What is implemented (confirmed against the code)

| Implemented                                                                                                                                         | Where                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Typed preferences, organization → team → project → user, locks, profiles applied at organization creation, advisory vs enforced keys, audit.        | `sdk/src/preferences`, `docs/architecture/projects-preferences.md`    |
| Guidance artifacts of kind `rule`, `skill`, `preference`, `template`, `harness-guide`, `model-guide`, at system, organization, team or one project. | `apps/api/prisma/schema/guidance.prisma`, `sdk/src/types/guidance.ts` |
| Canary/stable publication, revisions, audit, live pickup by MCP within seconds.                                                                     | `docs/architecture/projects-guidance.md`                              |
| Applicability by work intent, role, harness, model, path, tool and error code.                                                                      | `guidanceApplicabilitySchema`                                         |
| `eight76 guidance import-repo`: archives AGENTS.md, CLAUDE.md, GEMINI.md, `.agents/rules`, `.agents/skills` per Project as `mirrored`.              | `cli/src/guidance-archive.ts`, `guidance.instruction-archive.ts`      |

### What is not implemented

1. **Several chosen Projects.** A rule applies to one Project, one team, or the whole organization. "Invoice, Console
   and Billing but not the rest" has no home.
2. **Delivery into repositories.** Mirrored copies are an archive; the resolver refuses to publish them. Nothing
   writes an organization's rules into a repository.
3. **Drift detection.** Nothing compares a repository's copy with the published revision. The 37 drifted files prove
   it is needed.
4. **A record of which rules a release was built under.**

### Design

1. `guidanceApplicabilitySchema` gains `projects: string[]` and `repositories: string[]`. An organization-scope artifact
   with a list applies to exactly those Projects or repositories; empty means all. No new scope type, no assignment
   table: the resolver already filters organization artifacts by applicability.
2. **The source of a shared rule is 876** for organizations that choose it (`sourceMode: projects`, today's default),
   or a designated repository path (`sourceMode: repository`, for organizations that keep rules in Git). Archived
   `mirrored` copies stay archives; promoting one to a shared rule is an explicit action that creates a `projects`
   artifact from it.
3. **A published revision is a release of that rule.** Repositories pin it.
4. `eight76 guidance sync` writes the rules and skills that apply to a repository into it as generated files: a header
   line with slug, revision and checksum, and a lock file `.agents/876.lock` listing `slug@revision`. Files without the
   header are the repository's own and are never touched. The developer or agent commits the result in a normal PR.
5. `eight76 guidance check` compares the working tree with the lock and the lock with the published revisions. It
   reports _edited copy_, _behind_, _missing_ and _unknown_. It records the result as a Verification on the repository.
   An organization can make a Release require a clean check (`releases.requireStandardsCheck`, default off; Efesto on).
6. Each Release stores `standardsSnapshot` (`slug@revision` list from the lock at the tagged commit).
7. Organization UI: a **Shared rules** page listing rules and skills with their Projects, repositories and drift. Project
   settings show the rules that apply and where each comes from.
8. Agents receive shared rules through `guidance_resolve` exactly as today; nothing preloads a whole library.

**Reconciling the 37 drifted files** is its own phase (Phase 13): a worker produces a per-file diff table; the
orchestrator decides the canonical text for each; the result is imported as organization rules assigned to the right
Projects; both repositories then run `guidance sync`.

Precedence does not change: the user's and the repository's own instructions win, organization guidance comes next.
Rules that must hold are enforced by the server, tests or the release check, never by Markdown alone.

## 8. Open-source tools (D06, D14, D16)

| Tool                           | Role                                                                                                                                                                                                                                                                   |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Changesets**                 | Change capture, versions, `CHANGELOG.md`. Independent versions; no `fixed` groups; `privatePackages: { version: true, tag: true }` so private apps are versioned and tagged; prerelease mode for staging (`alpha`). Used by the Vercel AI SDK and most pnpm monorepos. |
| **Turborepo**                  | Already present. Decides what to **test**, never what to release.                                                                                                                                                                                                      |
| **Vercel production branches** | `release/<app>` per project, moved only by the release command.                                                                                                                                                                                                        |
| **Netlify CLI**                | Already the production path. The release command wraps it.                                                                                                                                                                                                             |
| **GitHub Releases**            | Tag pages with public notes and the tarball attached.                                                                                                                                                                                                                  |
| **Renovate**                   | After a package leaves the monorepo: adoption PRs in consumers, grouped per policy.                                                                                                                                                                                    |
| **git filter-repo**            | Extracting a directory with its history.                                                                                                                                                                                                                               |
| **splitsh-lite**               | Read-only mirrors of subdirectories (the Symfony and Laravel pattern) for the AI-tool size problem before any real split.                                                                                                                                              |
| **npm provenance / Sigstore**  | When a working CI exists. Until then, sha256 recorded in the Release (as `vendor/projects-sdk/provenance.json` does).                                                                                                                                                  |
| Not chosen                     | semantic-release (no release decision), release-please (commit-message driven; the Anthropic SDKs use it with generated code, which we do not have), Nx release (a second build system).                                                                               |

## 9. The v0 sweep (D01, D02, D03)

| #   | Where         | Finding                                                                                                                                                                                                                   | Phase                         |
| --- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| 1   | Both          | `/v1/` on every route: ≈1,350 references in Community, ≈2,900 in the monorepo. Also external registrations: webhooks (GitHub, Stripe, Twilio, WorkOS), OAuth callbacks, cron paths, docs.                                 | 05                            |
| 2   | Monorepo Core | `manifest_version: 1` (69 references), "permanent provisioning manifest v1 protocol" in `packages/core/src/types/provisioning.ts`, `manifest-v1` in `provisioning-policy.ts`; stored records; Console provisioning utils. | 04                            |
| 3   | Community     | `sdk/src/shared/core/types/provisioning.ts` mirrors #2.                                                                                                                                                                   | 04 (follows Core)             |
| 4   | Community     | `PROJECTS_CLIENT_CONTRACT = 1`, `MIN_SUPPORTED_CLIENT_CONTRACT = 1`.                                                                                                                                                      | 03a                           |
| 5   | Community     | MCP `development_policy_adopt_v2`, SDK `adoptV2`, `handleDevelopmentPolicyAdoptV2`: a migration action between two policy versions. Deleted with the policy-1 path (one policy, nothing to adopt).                        | 03b                           |
| 6   | Community     | Delivery `policyVersion` 1 \| 2, `scopeVersion ≥ 2` checks in worker authorization, snapshot `version: 1 \| 2`, "tracking-v2" error text, legacy policy-1 paths.                                                          | 03b                           |
| 7   | Community     | `RunFinalizationSnapshotV1`, `AttachmentCursorV1`.                                                                                                                                                                        | 03a                           |
| 8   | Community     | `docs/architecture/agents-docs-v2-contract.md`, `projects-live-view-v2.md`.                                                                                                                                               | 03a                           |
| 9   | Community     | Release form placeholder `v1.0.0`.                                                                                                                                                                                        | 03a                           |
| 10  | Both          | `.agents/rules/unversioned-defaults.md`: "version 1 … Pinned at 1 or absent".                                                                                                                                             | 03a, 04 (text in `guidance/`) |
| 11  | Monorepo      | Flag keys `crm_v2`, `console_search_bar_v2`.                                                                                                                                                                              | 04                            |
| 12  | Monorepo Core | Report definition `version` (positive integer). Classified in Phase 01: revision counter (keep) or format version (→ 0).                                                                                                  | 01, 04                        |
| 13  | Both          | Package versions: monorepo `0.0.0`; Community `0.1.0`/`0.2.0` → reset to `0.0.0` (never released).                                                                                                                        | 09                            |
| —   | Not changed   | Revision counters, Prisma migration names, third-party ids (`mimo-v2`, TypeDoc `2.0`), the archive tag `backup/live-view-v2-combined`.                                                                                    | —                             |

Phase 05 is the expensive one: it breaks every running client at once and needs a deploy of every site. At 15 Netlify
credits per production deploy, about 14 sites cost about 210 of 300 monthly credits, so the window is planned for the
Vercel return (about 2026-11-29) or the start of a credit month, and only after the other agent's current deploys are
finished.

## 10. Data model (D07, D08, D09)

Three new records, one extended, one schema field added. Exact Prisma in the Phase 06 briefs.

**`ReleaseUnit`** (new, 1:1 with a Software entity)
`id, tenantId, projectId, softwareEntityId (unique), packageName (unique per tenant, nullable for apps), repositoryId,
sourcePath, distribution (npm | tarball | netlify | vercel | container | store | none), tagPrefix, releasePolicy
(manual | train), createdAt, updatedAt`.

**`Release`** (extended, clean cut)
Adds `releaseUnitId` (required), `version` (`0.x.y` with optional prerelease, unique per unit), `channel` (alpha | beta |
stable), `status` (`draft | candidate | released | withdrawn`, replacing `planned | released | archived`), `commitSha`,
`tag`, `buildNumber`, `artifact` (JSON: kind, url, sha256), `billOfMaterials` (JSON list: package, version, source
`workspace | registry`, commit), `standardsSnapshot` (JSON), `notes` (JSON: internal, public, upgrade, store per locale,
each with `state draft | approved` and `approvedBy`), `approvedByUserId`, `approvedAt`, `publishedAt`. `name` becomes
the display string (`Invoice 0.4.0`). The Issue link stays. Existing rows are migrated to a unit per Project
(pre-release data; no compatibility path).

**`ChangeEntry`** (new)
`id, tenantId, releaseUnitId, releaseId (null = unreleased), bump (patch | minor), category (added | changed |
deprecated | removed | fixed | security), summary, userVisible (bool), breaking (bool), migration (text), source
(changeset path or manual), commitSha, pullRequestUrl, issueId, executionId, createdBy (user or execution),
createdAt`.

**`Deployment`** (new)
`id, tenantId, releaseId, environment (preview | staging | production), edition (community | cloud | none), provider
(netlify | vercel | other), providerDeployId, url, status (started | succeeded | failed | rolled-back), actor (user or
execution), replacesDeploymentId, startedAt, finishedAt, verificationId`. A failed attempt is a row with `failed`;
there is no separate attempt table.

**Derived, not stored:** current version per environment (latest succeeded production `Deployment`), compatibility
and "behind" (bills of materials + `consumes` relations + latest releases), adoption state, pending changes
(unreleased `ChangeEntry` rows).

**Guidance:** `applicability.projects`, `applicability.repositories` (§7).

**Permissions** (Projects catalog, reconciled in Phase 06a): `releases.read`, `releases.manage` (draft, candidate,
notes), `releases.publish` (tag, publish, mark released), `deployments.record`, `deployments.promote`. Editing Issues
never implies publishing. Every transition is an event with the verified actor.

**MCP tools** (text in [guidance/mcp-tools.md](guidance/mcp-tools.md)): `release_units_list`, `release_status`,
`release_prepare`, `release_get`, `release_update`, `release_notes_context`, `release_notes_update`,
`deployment_record`. **CLI:** `eight76 release status|prepare|publish`, `eight76 deploy <unit> --env … [--prod]`
(wraps the provider and records), `eight76 deploy record`, `eight76 guidance sync|check|diff`.

## 11. Phases

Phases 01–02 and 13 can start now; nothing in them touches deploy configuration or the other agent's branches.
Phases that change deploy wiring (11) or need a deploy window (05, 12) wait for the other agent's deploys and the
window in §9.

| Phase | Outcome                                                                                                                                       | Brief                                  | Repo                 | Depends on           | Worker (runbook §2)                          |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | -------------------- | -------------------- | -------------------------------------------- |
| 00    | Agent text and rule text written                                                                                                              | (orchestrator, `guidance/`)            | —                    | —                    | Orchestrator — done                          |
| 01    | Baseline audit: verified feature status, every `/v1` dependency incl. external registrations, version-field classification, UI→domain finding | [01](briefs/01-baseline-audit.md)      | both, read-only      | —                    | Argon high                                   |
| 02    | SDK, service and product Projects, Software entities, relations, repositories registered                                                      | [02](briefs/02-projects-and-units.md)  | 876 data             | —                    | Sonnet low (user's choice)                   |
| 03    | Community v0 contracts                                                                                                                        | [03 index](briefs/03-community-v0.md)  | Community            | 01                   | 03a Argon high, 03b Codex Sol high           |
| 04    | Monorepo v0 contracts (manifest 0, flags, rule text, report version)                                                                          | [04](briefs/04-monorepo-v0.md)         | monorepo             | 01                   | Codex Sol high                               |
| 05    | `/v0/` cut across both repositories and external registrations, one window                                                                    | [05 index](briefs/05-v0-http-cut.md)   | both                 | 01, 03, 04, window   | Hydrogen chunks + Sonnet high fix            |
| 06    | Release model: `ReleaseUnit`, `Release`, `ChangeEntry`, `Deployment`, API, SDK, MCP, permissions                                              | [06 index](briefs/06-release-model.md) | Community            | 03a                  | Codex Sol high                               |
| 07    | CLI: changeset and lockfile readers, `release`, `deploy`, bill of materials, Netlify/Vercel wrappers                                          | [07](briefs/07-release-cli.md)         | Community            | 06                   | Codex Sol high                               |
| 08    | Views: Releases page, unit page, compatibility, "What's deployed"                                                                             | [08](briefs/08-release-views.md)       | Community            | 06                   | agy Claude Sonnet (UI)                       |
| 09    | Changesets in both repositories; Community packages reset to 0.0.0; prerelease `alpha`                                                        | [09](briefs/09-changesets.md)          | both                 | 06                   | Argon high                                   |
| 10    | Release notes: context tool, notes views, store limits, preferences, guidance installed                                                       | [10](briefs/10-release-notes.md)       | Community            | 06                   | Codex Sol high                               |
| 11    | Deploy control: Vercel production branches, ignore script for previews, Netlify release command                                               | [11](briefs/11-deploy-control.md)      | monorepo, Community  | 07, other agent done | Orchestrator + Argon high                    |
| 12    | Pilot: Invoice, Console and their packages recorded end to end; Cloud pin bumped; first `0.1.0-alpha`                                         | [12](briefs/12-pilot.md)               | both                 | 02, 07–11            | Orchestrator                                 |
| 13    | Rule drift table for the 37 + 33 files; canonical text decided                                                                                | [13](briefs/13-rule-drift.md)          | both, read-only      | —                    | Argon high (table), orchestrator (decisions) |
| 14    | Shared rules: `projects`/`repositories` applicability, Shared rules page, promote-from-mirror                                                 | [14](briefs/14-shared-rules.md)        | Community            | —                    | Codex Sol high + Sonnet (UI)                 |
| 15    | `guidance sync`, `check`, `diff`, lock file, Verification, release check; both repositories synced                                            | [15](briefs/15-guidance-sync.md)       | Community, then both | 13, 14               | Codex Sol high                               |
| 16    | Cloud: pin bump, Console links to Projects release views, edition map rows                                                                    | [16](briefs/16-cloud.md)               | monorepo             | 08, 10, 15           | Argon high                                   |
| 17    | Split readiness report and read-only mirrors (recommendation only; no extraction)                                                             | [17](briefs/17-split-readiness.md)     | monorepo, read-only  | 12                   | Argon high                                   |

Two lanes run in parallel from the start: **release lane** (03 → 06 → 07/08/09/10) on the main host, **rules lane**
(13 → 14 → 15) on claudebox. 02 and 01 run immediately on either.

## 12. Acceptance scenarios (from Codex, kept)

| Id  | Scenario                                                                                                                         | Proven in |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | --------- |
| A   | One shared rule, assigned to four Projects, resolves in all four; running Briefs keep their snapshot.                            | 14        |
| B   | A repository with an edited or old copy is reported by `guidance check`; nothing is overwritten silently.                        | 15        |
| C   | A Billing SDK change tests Invoice and Console and deploys neither.                                                              | 11, 12    |
| D   | Invoice adopts the new SDK and releases; Console keeps its earlier bill of materials.                                            | 12        |
| E   | A breaking Billing change produces a coordinated group listing every consumer.                                                   | 12        |
| F   | Several merges to `main`: unreleased entries accumulate; production unchanged.                                                   | 12        |
| G   | An approved candidate produces one tag, one artifact sha256, one changelog section, one audit event; a retry does not duplicate. | 07        |
| H   | A failed deploy is recorded as failed; the unit's production version does not change.                                            | 07        |
| I   | A unit's `repositoryId` changes; its Project, releases and consumers are unchanged.                                              | 06        |
| J   | Community runs the whole flow with no 876 provider; Cloud runs it through the pinned SDK.                                        | 12, 16    |
| K   | No `v1`/`v2` contract, name or reader remains outside history; all first-party versions are `0.x.y`.                             | 05        |

## 13. Splitting the monorepo (recommendation, D16; not in this implementation)

**Goal:** smaller repositories that AI tools can load, without losing shared rules, history or control.

**Stage 0 — now, no split.** Make the repository workable for AI tools without moving code:

- `git sparse-checkout` per product (Invoice: `apps/invoice packages/invoice packages/billing …`), so a clone or an
  import contains one product and what it uses.
- Read-only mirrors with **splitsh-lite**: `876-invoice-mirror` etc. regenerated from `main`, for tools that only take
  a repository URL. Nobody commits to a mirror.
- Per-product `AGENTS.md` routing so an agent loads one product's rules.

**Stage 1 — release in place.** Phases 06–12: every unit versioned, tagged, recorded; deploys only from tags. This is
the real precondition. A split before it just moves the problem.

**Stage 2 — consumers pin.** Inside the monorepo, switch one product (Invoice) from `workspace:*` to exact versions of
the packages it uses, installed from tarballs or a private registry (GitHub Packages). This is the "simulated split":
the product now behaves as if it lived elsewhere. Fix whatever breaks (usually hidden imports of unpublished paths).

**Stage 3 — products leave.** Move products that nothing imports, one at a time, with `git filter-repo --path
apps/invoice --path packages/invoice`: Invoice, Console, Enterprise, the Account site, Projects Cloud. Each keeps its
Project; only `repositoryId` changes. Renovate opens adoption PRs.

**Stage 4 — services leave when they need to.** A service and its SDK move together (`876-billing`: Billing API,
worker, `@876/billing`) only when its cadence or team differs. Foundations (`@876/core`, `@876/ui`, the Core API) stay in
the remaining repository, which becomes the **platform repository**. Not every package needs its own repository.

**Across machines.** Each repository is cloned on both servers. Shared rules arrive by `guidance sync` and are checked
before each phase. A change across repositories is one Goal with an Issue per Project, one lane per repository,
ordered producer first: the producer releases, then consumers adopt. Local work across repositories uses pnpm
`overrides` with `link:../876-billing/packages/billing` during development, never committed.

**Order of extraction**, decided by the Phase 17 readiness report: products first (they have consumers of nothing),
services by need, foundations last or never.

## 14. Editions (D17)

| Capability                                           | Community               | Cloud                                          |
| ---------------------------------------------------- | ----------------------- | ---------------------------------------------- |
| Release units, releases, change entries, deployments | Yes                     | Yes (same code, pinned SDK)                    |
| Changeset, lockfile, changelog readers; CLI          | Yes                     | Yes                                            |
| Release notes context and views; store limits        | Yes                     | Yes; plus an 876-provided drafting model later |
| Netlify/Vercel deploy wrappers                       | Yes (user's own tokens) | Yes; 876-managed tokens                        |
| Shared rules applicability, sync, check              | Yes                     | Yes; Efesto's library managed from Console     |
| Cross-product release view                           | Projects org page       | Projects org page; linked from Console         |

Projects itself releases the same way: Community tags `0.x.y` with public notes (GitHub Release, later npm for the
SDK, MCP and CLI); Cloud deploys the tags it pins.

## 15. Decisions

| Id                                                      | Decision                                                                                    |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| [D01](decisions/D01-everything-is-v0.md)                | Software `0.x.y`; contracts `0`; revision counters and history untouched                    |
| [D02](decisions/D02-http-prefix-v0.md)                  | `/v1/` → `/v0/` in one coordinated window, external registrations included                  |
| [D03](decisions/D03-client-compatibility-by-version.md) | Client compatibility compares package versions; the integer contract goes                   |
| [D04](decisions/D04-merge-is-not-release.md)            | `main` → previews and staging; production only from a release tag                           |
| [D05](decisions/D05-semver-zero.md)                     | Minor = breaking; first production release is `0.1.0`; staging is `alpha`                   |
| [D06](decisions/D06-changesets.md)                      | Changesets, independent, no fixed groups; Renovate after a split                            |
| [D07](decisions/D07-release-unit.md)                    | Release unit = Software entity + `ReleaseUnit`; a Release is one version of one unit        |
| [D08](decisions/D08-four-records.md)                    | `ReleaseUnit`, `Release`, `ChangeEntry`, `Deployment`; everything else derived              |
| [D09](decisions/D09-bill-of-materials.md)               | Build once; every release stores its bill of materials and artifact sha256                  |
| [D10](decisions/D10-projects-per-service.md)            | A Project per service, product and shared library; an SDK lives with what it is a client of |
| [D11](decisions/D11-breaking-service-changes.md)        | Breaking service changes ship as a coordinated Goal in one window                           |
| [D12](decisions/D12-one-source-many-notes.md)           | Change entries → changelog, internal log, public notes, upgrade notes, store text           |
| [D13](decisions/D13-shared-rules.md)                    | Shared rules: applicability lists, generated copies with a lock, drift check                |
| [D14](decisions/D14-no-ci-dependency.md)                | Release commands run locally or in the daemon; sha256 provenance until CI works             |
| [D15](decisions/D15-deploy-wiring.md)                   | Vercel production branch per app; Netlify `--prod` from the tag; every deploy recorded      |
| [D16](decisions/D16-split-strategy.md)                  | Release in place, pin, then move products; the monorepo becomes the platform repository     |
| [D17](decisions/D17-editions-and-defaults.md)           | Edition split; gates default off; Efesto's defaults                                         |
| [D18](decisions/D18-ui-depends-on-domains.md)           | `@876/ui` must not import domain SDKs; fixed in UI before any split                         |
