# Phase 15: guidance sync, check and diff

**Worker:** Codex Sol high. **Branch:** after 14a, and after 07 is committed (both edit `cli/src/cli.ts`). Read
`00-shared-rules.md` first. Decision D13. Text: `guidance/cli-text.md` (commands, output lines, header, lock format).

## API

1. `GET /organizations/:organizationId/guidance/for-repository?repository=<id|url>` returns every published artifact of
   kind `rule` or `skill` that applies to that repository (organization or team scope; applicability lists matched as
   in 14a, a Project matches when the repository is bound to one of its Software entities or is registered for it),
   with slug, kind, revision, body, and target path:
   - `rule` → `.agents/rules/<slug>.md` (a slug with `/` keeps its folders);
   - `skill` → `.agents/skills/<slug>/SKILL.md`.
2. `POST /organizations/:organizationId/repositories/:repositoryId/standards-checks` records the result of a check as a
   Verification (find the Verification module and its subject types; add `repository` as a subject if missing) with
   `result: clean | findings`, the finding list and the lock contents.
3. Release service (06a): `releases.requireStandardsCheck` reads the latest of these Verifications. Replace the
   `TODO(guidance)` left by 06a.

## CLI (`cli/src/guidance-sync.ts`, wired under the existing `guidance` group)

- `sync`: fetch for the current repository (origin URL); for each artifact write the file with the header line from
  `cli-text.md` (sha256 of the body after the header); delete files that carry an `876:shared` header but are no longer
  returned; never touch files without the header; write `.agents/876.lock` (sorted, format in `cli-text.md`). Print the
  sync line.
- `check [--strict]`: for each lock entry compare file presence and body sha256 (`edited`, `missing`), compare lock
  revision with the latest published (`behind`); files with a header but no lock entry → `unknown`. Post the result
  (2.). Exit 1 only with `--strict` and findings.
- `diff <slug>`: unified diff between the file body and the published revision.
- If `pnpm check:instructions` exists in the repository, run it after `sync` and print its result.

## Tests

Temp repositories: first sync writes files and lock; local edit → `edited`; new revision → `behind`; removed assignment
→ file deleted on sync; local file without header untouched; check posts a Verification (mocked API). Scenario B.

## After merge (orchestrator)

Import the canonical rules decided in Phase 13 as organization artifacts, assign them, run `sync` in both repositories
on the feature branches, commit, and run `check`.

## Additions from the feature review (D19)

1. `diff --all [--json]` lists every differing file (I28).
2. `diff <slug> --propose-upstream`: `POST /organizations/:organizationId/guidance/:guidanceId/proposals` (permission
   `guidance.draft`) with the local body; creates a draft revision with change summary "Proposed from {repository} by
   {actor}"; the published revision is unchanged (I28).
3. `sync --channel canary`: the for-repository route accepts `channel=canary` and returns canary revisions where they
   exist; the lock records `"channel": "canary"` per entry; `check` compares against the same channel (I29).
4. `check` adds `broken` findings for relative Markdown links in shared files whose target does not exist in the
   repository (I31).
