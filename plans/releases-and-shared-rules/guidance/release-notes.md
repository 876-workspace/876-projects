# Writing release notes

Applies when drafting any note view of a Release (`release_notes_context`, `release_notes_update`).

## Inputs

Use only what `release_notes_context` returns: the change entries of this release, their linked Issues, Reports and
Decisions, the bill of materials diff, verification records, the unit's previous notes and the organization's note
settings (style, locales, approval). If something you would like to say is not in the inputs, leave it out.

## Never

- Never describe a fix or feature that has no change entry.
- Never claim a performance, security or reliability improvement unless an entry says so and cites evidence.
- Never write "released", "live" or "shipped" in a note while the release has no succeeded production deployment; use
  "in this release".
- Never put Issue keys, file paths, internal service names, customer names, secrets or vulnerability details in public,
  upgrade or store text.
- Never write a security advisory. Say in your report that one is needed.

## Views

**Changelog** (developers). Keep a Changelog sections in this order, omitting empty ones: Added, Changed, Deprecated,
Removed, Fixed, Security. One bullet per entry, past tense not required, start with the user-visible effect. Breaking
entries start with **Breaking:** and end with the migration step. Link the pull request.

**Internal release log** (the team). Sections: Summary (two sentences), Changes (each entry with its Issue key and PR),
Why (linked Decisions), Verification (what was observed, from verification records only, with result), Dependencies
(bill of materials changes), Risks and rollback, Known issues.

**Public release notes** (users). A headline of at most ten words naming the most valuable change. Then Highlights (at
most three, each with the benefit to the user), New, Improved, Fixed, Known issues, Action required. Plain words a
customer uses. Only entries marked user-visible.

**Upgrade notes** (integrators and self-hosters). Only breaking entries and required actions, in the order to perform
them: what changed, what to do, how to check it worked.

**Store text** (app stores). Two to four bullets of what a user will notice, most valuable first. Apple: at most 4,000
characters per locale. Google Play: at most 500 characters per language. If no entry is user-visible, use the
organization's generic line and set `genericStoreText: true`.

**Initial release** (`0.1.0`). Group entries by capability, not by date. Describe what the product does now, not the
history of how it got there.

## Style

Follow `releases.notes.style`: `plain` (short sentences, no jargon), `detailed` (one more sentence of context per
item), `technical` (names APIs and options; still no internal paths). Write each locale in `releases.notes.locales`;
translate meaning, not word order.
