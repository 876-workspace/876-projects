# L13: Git-canonical shared rules

**Trigger:** an organization chooses `sourceMode: repository`. D19 (I33), D13. Text: `guidance/later.md` § L13.

## Do

1. `eight76 guidance publish-from-repo [--path .agents]` in the canonical repository: for each file mapped to a
   `repository`-mode artifact (slug from the path), draft and publish a revision whose `sourceRevision` is `HEAD` and
   whose checksum is the body's; unchanged files are skipped. Requires `guidance.publish`.
2. Optional GitHub push webhook (L05's GitHub verifier) on the canonical repository's default branch runs the same
   publish server-side by fetching the changed files through the GitHub integration.
3. Cloud: Console's Server Guidance page links each organization rule to its Projects Shared rules page instead of
   editing assignments itself.

## Tests

Publish idempotency, checksum, permission refusal.
