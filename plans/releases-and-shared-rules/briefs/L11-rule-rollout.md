# L11: rule rollout across repositories

**Trigger:** more than three repositories under shared rules. D19 (I29). Text: `guidance/later.md` § L11.

## Do

`eight76 guidance rollout <slug>` and a button on the shared rule: for each assigned repository whose last check says
`behind` for that slug, open or update one Issue in the repository's Project ("Sync shared rule {slug} to revision {n}")
with the sync command; complete it when a later check shows the repository current. The Shared rules page shows
"{k} of {n} repositories on revision {r}".

## Tests

Issue opened once per repository, updated on a newer revision, completed on a clean check.
