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
