# Changes, releases and deploys

**Read when:** finishing a change to a package, app or service; preparing, publishing or deploying a release; writing
release notes; touching deploy configuration.

**Skip when:** the change touches only docs, plans or tests.

Decisions: `plans/releases-and-shared-rules/decisions/D04`, `D05`, `D06`, `D09`, `D12`, `D15` (Community).

## Merging is not releasing

- `main` is always releasable and is never a release. A push to `main` may produce preview or staging deployments,
  never a production deployment.
- Production deploys only an artifact built from a release tag `<unit>@<version>`.
- Affected-package detection decides what is tested and previewed, never what is released.

## When you change a releasable unit

1. Add a changeset: `pnpm changeset`. Name every unit whose shipped behaviour changes. Pick `patch`, or `minor` for a
   breaking change. Write one line a user of that unit would understand. No Issue keys, no file paths.
2. A change to only tests, docs, plans or rules needs no changeset.
3. Do not edit `version` in `package.json`, and do not edit `CHANGELOG.md` by hand. `eight76 release prepare` does both.

## Releasing and deploying

- Run `eight76 release status` to see pending changes per unit.
- `eight76 release prepare <unit>` versions the chosen unit only, computes its bill of materials and creates the
  candidate in 876 Projects.
- `eight76 release publish <unit>` tags, packs and records. It never deploys.
- `eight76 deploy <unit> --env staging|production` deploys the tagged artifact and records the deployment. Production
  needs `--prod` and the `deployments.promote` permission.
- Never run `changeset publish`, `netlify deploy --prod` or `vercel --prod` directly for a release unit.
- Migrations are a release step before the service deploy, never a side effect of a web build.
- A breaking change to a running service ships with every consumer in one coordinated Goal (D11).

## Release notes

Write facts in the changeset line. Notes for each audience are drafted from change entries with
`release_notes_context`; follow the `projects/release-notes` guidance.
