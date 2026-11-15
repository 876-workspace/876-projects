# L03: translation staleness

**Trigger:** a unit has more than one locale in `releases.notes.locales`. D19 (I9). Text: `guidance/later.md` § L03.

## Do

1. In `Release.notes`, each non-primary locale body stores `sourceHash` = sha256 of the primary locale body it was
   translated from. The primary locale is the first in `releases.notes.locales`.
2. A locale is stale when its `sourceHash` differs from the current primary body's hash. `release_notes_context` accepts
   `staleLocalesOnly`; approval of the public or store view is refused while a locale is stale when approval is
   required (`projects/release-notes-stale-locale`).
3. UI: "Out of date" badge on stale locale tabs.

## Tests

Hash set on save, stale after primary edit, approval refusal, context filter.
