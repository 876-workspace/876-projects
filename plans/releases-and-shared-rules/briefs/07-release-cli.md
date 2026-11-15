# Phase 07: release and deploy CLI

**Worker:** Codex Sol high. **Branch:** `feature/releases-and-shared-rules` after 06b (06c not required). Read
`00-shared-rules.md` first. Decisions: D04, D06, D09, D14, D15.

## Read first

`cli/src/cli.ts` (command dispatch at the `group ===` blocks and the usage text near line 338), `cli/src/guidance-archive.ts`
(pattern for a command that reads the repository and calls the API), `cli/src/plans.ts`, `cli/src/commits.ts`,
`sdk/src/resources/releases.ts` after 06b, `guidance/cli-text.md` (all output text).

## Commands

New files `cli/src/release.ts`, `cli/src/deploy.ts`, `cli/src/changesets.ts`, `cli/src/bill-of-materials.ts`, each with
tests. Wire into `cli.ts` and the usage text (lines from `guidance/cli-text.md`).

### Unit resolution

A unit is named by key, package name or tag prefix. The CLI lists the Project's units (`--project <id|key>`, or the
default project from login) and matches. Repository root is `git rev-parse --show-toplevel`.

### `changesets.ts`

Parse `.changeset/*.md` (front matter `"<package>": patch|minor`, body = summary). Return entries per package. No
dependency on `@changesets/*` packages for reading.

### `release status [unit]`

Reads units and their `status` endpoint, plus local pending changesets. Prints the lines in `cli-text.md`. Local
changesets not yet in 876 are shown with `(local)`. Non-zero exit never.

### `release prepare <unit...> [--version] [--pre alpha] [--goal]`

1. Refuse with a clear message unless the working tree is clean and `HEAD` is on `main` or a `release/*` branch.
2. Sync change entries: for every changeset naming the unit, `POST change-entries` (idempotent by `source` = changeset
   file name + unit) with `commitSha` = the commit that added the file (`git log --diff-filter=A --format=%H -1 -- <file>`),
   PR URL from the merge commit message when present.
3. Version only the chosen units: move every changeset file that names no chosen unit to a temporary directory; split a
   changeset that names chosen and unchosen units into two files (chosen part stays); run
   `pnpm changeset version` (or `pnpm changeset pre enter alpha` first when `--pre alpha` and not already in pre mode);
   restore the moved and split files exactly. Test this with fixtures, including the restore after a failure.
4. Read the new version from the unit's `package.json`; call `POST …/releases/prepare` with it; then
   `PATCH` status `candidate` with `commitSha` = `HEAD` after the version commit is made **by the user** — the command
   prints the `git add`/`git commit -m "release: <unit>@<version>"` lines and stops. A second run of `prepare` on a clean
   tree whose `HEAD` commit message is that line moves the Release to `candidate` with that commit.

### `release publish <unit...>`

1. The Release is `candidate` and `HEAD` equals its `commitSha`.
2. Bill of materials: `pnpm list --json --depth Infinity --filter <package>` at that commit → every `@876/*` package with
   version and source (`workspace` when the lockfile entry is `link:`/`workspace:`, else `registry`) and commit `HEAD`.
3. Artifact: for packages `pnpm pack` into a temp dir → sha256; for apps the artifact is the commit (sha256 of
   `git archive HEAD -- <sourcePath>`), and the built output's digest is recorded later by `deploy`.
4. Standards snapshot: contents of `.agents/876.lock` if present, else null.
5. `git tag -a <tagPrefix>@<version> -m "<unit> <version>"` and `git push origin <tag>`. If the tag already exists on the
   same commit, continue (idempotent); on another commit, stop.
6. For `distribution: npm` units with `private: false`: `pnpm publish --no-git-checks` only when the flag `--npm` is given
   (publication to npm is a separate decision); otherwise record the tarball.
7. `PATCH` status `released` with tag, artifact, bill of materials, standards snapshot, and `notes.changelog` = the
   unit's `CHANGELOG.md` section for this version (state `approved`; it is generated).
8. Print the publish line. Never deploy.

### `deploy <unit> --env staging|production [--prod] [--version]`

1. Production requires `--prod` and a `released` Release; staging accepts a candidate.
2. `git worktree add <tmp> <tag or commitSha>`; run from there; remove the worktree afterwards (also on failure).
3. `POST deployments` with status `started`.
4. Provider from `ReleaseUnit.distribution` and `deployConfig`:
   - `netlify`: the command in `deployConfig.command` (copied from `docs/deployment/netlify.md` for that unit), with
     `--prod` only for production; `CI=1`, stdin from `/dev/null`; parse the deploy id and URL from `--json` output.
   - `vercel`: fast-forward `release/<app>` to the commit and push (`git push origin <sha>:refs/heads/release/<app>`);
     poll the Vercel API for the deployment of that commit using `VERCEL_TOKEN` from the environment; never print it.
   - anything else: refuse with "No deploy command for {unit}; use eight76 deploy record."
5. `PATCH` the Deployment `succeeded` or `failed` with provider id, URL, `finishedAt`, and on success
   `replacesDeploymentId` = the previous succeeded deployment in that environment.
6. Print the success or failure line.

### `deploy record`

Flags `--release --env --provider --url --status [--provider-id]`; one `POST`.

## Tests

Fixture repositories in a temp dir (git init, a pnpm workspace with two packages, changesets). Cover: status, prepare
with selection and restore, publish idempotency (scenario G), deploy failure recorded as failed with the previous
version still current (scenario H, provider mocked).

## Additions from the feature review (D19)

Text: `guidance/cli-text.md` § "Added by the feature review".

1. `prepare --commit`: makes the release commit itself (`release: <unit>@<version>`) and moves the Release to
   `candidate` in one run; the two-step flow stays for people who want to inspect first (I43). `prepare --at <sha>`
   runs in a temporary worktree at that commit on `main` (I4).
2. `release hotfix <unit> --from <tag>`: creates `release/<unit>-<0.minor>` from the tag, prints the hotfix line;
   `release status` shows the hotfix badge using `git cherry main <branch>` (I4).
3. **Linked Issues (Linear).** `prepare` scans commit messages between the previous tag of the unit and the release
   commit, limited to commits touching `sourcePath`, with the existing magic-word parser
   (`apps/api/src/modules/development-links/magic-words.ts`; call through the API if the parser is server-only) and
   links the referenced Issues to the Release.
4. **Migrations (I17).** `prepare` lists files matching `deployConfig.migrationGlobs` added in the release range; stores
   them in `artifact.migrations`; prints the migrations line; `deploy` prints it again before a production deploy.
5. **Local dependency guard (I39).** `prepare` and `publish` refuse when `package.json` or the lockfile of the unit
   resolves an `@876/*` or any dependency through `link:` or `file:` outside the repository root.
6. **Smoke check (I15).** After a succeeded deploy, if `deployConfig.smoke` exists, GET the URL with the timeout;
   record a Verification linked to the Deployment (`verificationId`) with status and duration; print the smoke line.
7. **Rollback (I14).** `deploy rollback`: calls the rollback route, then deploys the target release's tag exactly as
   `deploy` does, completes the Deployment, prints the rollback line.
8. `release impact`, `release status --compare`, `release verify` call the 06d routes / print
   `shasum -a 256 <file>` with the expected digest.
9. **Freeze.** `deploy --env production` prints the freeze warning when the API returns one; with `block` it stops unless
   `--override-reason` is given.

Tests for each: hotfix branch and cherry detection, issue linking from commit messages, migration listing, link guard,
smoke pass/fail recorded, rollback sequence with a mocked provider, freeze block and override.
