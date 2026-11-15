# Phase 10: release notes

**Worker:** Codex Sol high. **Branch:** after 06c. Read `00-shared-rules.md` first. Decision D12. Text:
`guidance/release-notes.md`, `guidance/mcp-tools.md` (`release_notes_context`, `release_notes_update`, errors),
`guidance/ui-copy.md` (Notes tabs).

## API (`apps/api/src/modules/releases/`)

1. `GET /releases/:releaseId/notes-context?views=` returns: release (unit, version, channel, previous released version),
   change entries with linked Issue (key, title), Execution report summary, Decisions linked to those Issues (title,
   status), verification records linked to the Release or its Issues (command, result), bill of materials diff against
   the previous release, previous release's notes, and settings: `releases.notes.style`, `releases.notes.locales`,
   `releases.notes.approval`, `releases.notes.genericStoreText` (preference, default "Bug fixes and improvements.").
   Deterministic; no model call.
2. `PATCH /releases/:releaseId/notes` saves views into `Release.notes`:
   ```json
   { "changelog": {"body": "...", "state": "draft"}, "internal": {...}, "public": {...}, "upgrade": {...},
     "store": {"apple": {"en": "..."}, "google": {"en": "..."}, "state": "draft", "generic": false} }
   ```
   Store limits: Apple 4,000, Google 500 characters per locale → `projects/store-text-too-long`. Setting
   `generic: true` is refused when any entry is `userVisible`.
3. `POST /releases/:releaseId/notes/:view/approve` (permission `releases.publish`) sets `state: approved`,
   `approvedBy`, `approvedAt`. When `releases.notes.approval` is `public`, moving the Release to `released` requires the
   public and store views approved; `all` requires every view present to be approved.
4. Preference definitions in `sdk/src/preferences/catalog.ts`: `releases.notes.style` (`plain|detailed|technical`,
   default `plain`, advisory), `releases.notes.locales` (string list, default `["en"]`, advisory),
   `releases.notes.approval` (`none|public|all`, default `none`, enforced), `releases.notes.genericStoreText` (string,
   advisory). Efesto's values are set by the orchestrator, not here.
5. The `changelog` view is not drafted: `release publish` (Phase 07) sends the unit's `CHANGELOG.md` section for
   the released version, which `changeset version` wrote. If Phase 07 is already merged, add that to
   `cli/src/release.ts` publish step 7 and its test.

## Guidance artifact

Seed `projects/release-notes` (kind `rule`, applicability `workIntents: ["release"]`, enforcement `recommended`) in
`sdk/src/guidance/seed.ts` with body `guidance/release-notes.md` exactly.

## MCP

`release_notes_context`, `release_notes_update` exactly from `guidance/mcp-tools.md`; approve stays UI and API only.

## UI

Add to the release detail Notes tabs (Phase 08): edit box per view, character counter for store text, approve button
(visible with `releases.publish`), generic-store-text checkbox. Copy from `guidance/ui-copy.md`.

## Tests

Context determinism (same inputs, same output), limits, approval gating per setting, generic refusal, seed present.

## Additions from the feature review (D19)

1. **Validator (I7, I8).** `apps/api/src/modules/releases/release-notes-validator.ts`, pure functions, used by
   `POST change-entries` (vague-entry check) and `PATCH …/notes` (claims-shipped, internal-reference, no-entry). Codes and
   messages from `mcp-tools.md`. Preference `releases.notes.lintMode` (`off | warn | block`, default `warn`). Internal
   references: Issue key pattern `\b[A-Z][A-Z0-9]{1,9}-\d+\b`, repository paths (`/` with a known source folder or a file
   extension), and the organization's Software entity keys of non-public units. Applies to public, upgrade and store views.
2. **Capability grouping (I13).** `notes-context?groupBy=capability` (default for a first `0.1.0` release): group entries
   by the Software entity (area, feature or subsystem) linked to each entry's Issue, then by Goal; include each group's
   entity summary.
3. **Template.** Include `ReleaseUnit.notesTemplate` in the context.
4. **Decisions and waivers (I5).** Include the approval Decision and waiver note under "Why".
5. **Project updates (I12).** In `apps/api/src/modules/coordination/draft-context.service.ts`, add releases and
   production deployments of the Project since the last update (version, date, approved public headline).
6. **Upgrade notes to agents (I25).** In `brief_context` (`delivery.context-service.ts`): when the Brief's Issue is an
   adoption Issue (external key `adopt:…`) or links a Release, attach that producer release's upgrade notes and breaking
   entries (bounded to 4,000 characters, newest first).
