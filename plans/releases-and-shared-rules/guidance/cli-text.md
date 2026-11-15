# CLI text

## Commands and help lines

```
eight76 release status [unit]          Show unreleased changes, proposed versions and who is behind
eight76 release prepare <unit...>      Version the chosen units and create candidates in 876 Projects
        --version <0.x.y>              Use this version instead of the proposal (one unit only)
        --pre alpha                    Prepare a prerelease for staging
        --goal <goal>                  Group the releases under a Goal
eight76 release publish <unit...>      Tag, pack and record the candidates. Never deploys
eight76 deploy <unit> --env <env>      Deploy the unit's latest release (or --version) and record it
        --prod                         Required for --env production
        --version <0.x.y>              Deploy this release instead of the latest
eight76 deploy record                  Record a deployment made another way (--release, --env, --provider, --url, --status)
eight76 guidance sync                  Write the shared rules and skills that apply to this repository
eight76 guidance check [--strict]      Compare this repository's copies with 876 Projects
eight76 guidance diff <slug>           Show how a copy differs from the published revision
```

## Output lines

- `release status`: `{unit}  {latest or "unreleased"}  →  {proposed}  ({n} changes{, breaking})` then, per consumer that is
  behind, `  {consumer} runs {version} ({k} behind)`.
- `release prepare`: `Prepared {unit} {version} ({n} changes). Candidate: {url}`.
- `release publish`: `Published {unit} {version}: tag {tag}, sha256 {first 12}. Not deployed.`
- `deploy` success: `Deployed {unit} {version} to {env} ({provider}): {url}`.
- `deploy` failure: `Deploy of {unit} {version} to {env} failed: {provider message}. Recorded as failed; {env} still runs {previous}.`
- `guidance sync`: `Wrote {n} shared files, removed {m}, kept {k} local files. Lock: .agents/876.lock. Commit them in a pull request.`
- `guidance check` clean: `Shared rules match 876 Projects ({n} files).`
- `guidance check` findings, one per line: `edited  .agents/rules/x.md (local changes to a shared file)`,
  `behind  .agents/rules/x.md (revision 3, latest 5)`, `missing .agents/skills/y/SKILL.md`, `unknown .agents/rules/z.md
(shared header, not assigned to this repository)`. Then: `Run eight76 guidance sync to update, or move local changes
into a repository-only file.`

## Generated file header

First line of every generated file, before any front matter:

```
<!-- 876:shared slug=<slug> revision=<n> sha256=<hex of the body after this line> — edit in 876 Projects, not here -->
```

## Lock file `.agents/876.lock`

```json
{
  "organization": "<organization id>",
  "generatedAt": "<ISO time>",
  "files": [
    {
      "path": ".agents/rules/versions.md",
      "slug": "versions",
      "revision": 4,
      "sha256": "<hex>"
    }
  ]
}
```

Sorted by `path`. No other fields.

## Added by the feature review (D19)

```
eight76 release prepare <unit> --commit        Also make the release commit (for agents and the daemon)
eight76 release prepare <unit> --at <sha>      Cut from an earlier commit on main
eight76 release hotfix <unit> --from <tag>     Branch release/<unit>-<0.x> from a production tag and prepare a patch
eight76 release impact <unit> [--create-goal]  Show direct and transitive consumers; optionally open a coordinated Goal
eight76 release status <unit> --compare <a> <b>  Compare two versions or environments
eight76 release verify <unit> <version>        Print the command that checks an artifact's sha256
eight76 deploy rollback <unit> --env <env> [--to <version>] --reason <text> [--withdraw]
eight76 guidance diff --all [--json]           Show every shared file that differs
eight76 guidance diff <slug> --propose-upstream  Send this repository's edit to 876 as a draft revision
eight76 guidance sync --channel canary         Use canary revisions in this repository (one pilot repository)
```

Output lines:
- hotfix: `Hotfix branch release/{unit}-{minor} from {tag}. Make the fix, then run eight76 release prepare {unit} --commit. Remember to cherry-pick the fix to main.`
- hotfix badge on status: `  hotfix {version} has {n} commits not on main`.
- impact: `{unit} is used by {n} units ({d} direct, {t} transitive):` then `  {consumer} ({project}) runs {version} in production [{workspace|registry}]`.
- migrations at prepare: `This release includes {n} migrations: {first path}{, …}. Run them before deploying the service.`
- smoke check: `Smoke check {url}: {status} in {ms} ms ({passed|failed}).` On failure add: `Roll back with: eight76 deploy rollback {unit} --env {env} --reason "smoke check failed"`.
- freeze warning: `Deploy freeze for {scope} until {until}: {reason}.` (error text in mcp-tools.md when blocking)
- rollback: `Rolled back {unit} in {env} from {current} to {target}. Recorded; {current} marked {rolled back|withdrawn}.`
- linked Issues at prepare: `Linked {n} Issues referenced in commits since {previous tag}.`
- link guard: same text as `projects/release-local-dependency`.
- propose upstream: `Sent your edit of {slug} as draft revision {n}. A maintainer publishes it in 876 Projects.`
- check broken link: `broken  .agents/rules/x.md links to {target}, which does not exist in this repository`.
