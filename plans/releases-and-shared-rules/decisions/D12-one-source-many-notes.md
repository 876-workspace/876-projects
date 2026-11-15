---
id: D12
status: accepted
date: 2026-11-15
---

# D12: One change entry, many note views

## Decision

- A `ChangeEntry` is written once per change per unit, from the changeset and the PR.
- Views generated from entries and then edited: changelog (Keep a Changelog), internal release log, public release
  notes, upgrade notes, store text (Apple up to 4,000 characters per locale; Google Play up to 500 per language).
- Drafting: `release_notes_context` returns entries, linked records, previous notes and the organization's note
  preferences; the calling agent drafts; `release_notes_update` saves. No paid server call in Community.
- New preferences: `releases.notes.style` (`plain | detailed | technical`, default `plain`), `releases.notes.locales`
  (default `["en"]`), `releases.notes.approval` (`none | public | all`, default `none`; Efesto `public`),
  `releases.requireStandardsCheck` (default off; Efesto on).
- AI may not state an unverified fix, invent a performance claim, or say "shipped" before a production Deployment.
- Security advisories are written and published by a person.
- Generic store text ("bug fixes and improvements") is allowed only when no entry is `userVisible`, and the release
  records the choice.

## Why

Five hand-written documents drift from each other and from the code; one structured source does not.
