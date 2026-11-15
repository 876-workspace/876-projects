# L09: move units to another repository

**Trigger:** split Stage 3 begins. D19 (I40), D16. Text: `guidance/later.md` § L09.

## Do

1. `POST …/release-units/:unitId/transfer-repository` (Project admin) `{ repositoryId, sourcePath, commitMap? }` updates
   the unit in one audited transaction. `commitMap` (the `filter-repo` output `old new` per line) is stored as an
   attachment on the unit and used to resolve old `commitSha` values in links to the new repository; tags are not
   rewritten.
2. `eight76 release transfer-repo <unit...> --to-repo <id|url> --path <path> [--commit-map <file>]`, then prints the
   `guidance sync` command to run in the new checkout.
3. Software entity bindings of the unit move to the new repository path.

## Tests

Transfer keeps releases, entries, deployments and consumers; commit map lookup; bindings moved.
