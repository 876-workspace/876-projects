<!-- 876:shared slug=projects/writing revision=1 sha256=396ba3307f4925fc55af09c76b0c9233da9675064745e7bfd49e7135caf68b0f — edit in 876 Projects, not here -->
# Writing in 876 records

**Read when:** writing the body of an Issue, Goal, milestone, Plan, phase, Brief, Report, Decision, comment, handoff or pull request, in 876 Projects, GitHub or a `plans/<slug>/` folder.

**Skip when:** writing code comments or product UI copy.

Titles are in [titles.md](titles.md). Section layouts per record type are in [templates.md](templates.md).

## Conventions

- Write plain, direct English. Short sentences, concrete names, no filler.
- Use sentence-case headings, H2 and H3 only.
- Write for a reader who never saw the conversation. Name the file, command, field or record instead of "the above" or "as discussed".
- Do not repeat the title, status or other metadata in the body. Never add a "Description" heading inside a description field.
- No empty sections. Omit a heading that has nothing under it. Simple Issues need no headings at all.
- Keep facts apart from assumptions. Label an assumption as one.
- Machine, account and owner-feedback details go in evidence or run settings, not in requirements.
- Never claim verification that was not run. Report a check as not run, with the reason.
- Module documentation lives in 876 Projects docs: update the existing page; don't create a new one.

## Canonical headings

Use the left-hand heading. Replace the synonyms on the right.

| Use                 | Instead of                    |
| ------------------- | ----------------------------- |
| Changed files       | Files touched                 |
| Verification        | Proof                         |
| Acceptance criteria | Done when                     |
| Requirements        | What to build, Wanted         |
| Known limitations   | Caveats                       |
| Follow-up actions   | Next actions                  |

## Style

- Cut filler and intensifiers: successfully, comprehensive, robust, seamlessly, leveraged, utilized. Say what happened.
- Give exact counts and names. Write "Passed 143 unit tests; integration tests not run", not "all tests pass".
- Lead with the result, then the detail.

## Markdown

- Sentence-case headings. Bold sparingly, for a term or warning, not for emphasis on whole sentences.
- Inline code for identifiers, paths, commands and field names. Put a language on every code block.
- Tables for comparisons and checks. Checklists for acceptance criteria.
- Dates in ISO 8601 (`2026-11-29`).
- No emojis. Few dividers. Link text describes the target ("the delivery lifecycle rule"), never "here".

## Rules for agents

- Never invent evidence: no made-up output, file paths, line numbers, counts or links. Cite what you observed.
- Do not state an assumption as a fact. Say "assumed" or "unverified".
- Do not narrate tool calls ("I will now run..."). Report results.
- Keep private infrastructure (hosts, internal URLs, account names, keys) out of public records.
- Do not widen scope silently. Name what you changed beyond the request, or leave it out.
- Do not invent terms. Use the words the code and existing records use.
- Update an existing record before creating a new one.
- Disclose every skipped check, with the reason.
