<!-- 876:shared slug=projects/titles revision=1 sha256=0f7961f08fc4d8e6a99734b5a1c87c08c6b8056f7eb3fc0aa80438e29dde56ce — edit in 876 Projects, not here -->
# Titles for 876 Projects records

**Read when:** writing or importing a title for a Goal, milestone, Issue, Plan, Decision, Brief, Report, Run or research item, in 876 Projects or in a `plans/<slug>/` folder.

**Skip when:** naming code, branches or commits; see [git-and-releases.md](git-and-releases.md) for those.

This mirrors the 876 Projects title guidance so it applies when 876 Projects is unreachable. Body structure is in [writing.md](writing.md) and [templates.md](templates.md).

## Rules for every title

- Sentence case, no trailing full stop, about 80 characters at most. Shorten the wording; never truncate mid-word.
- Name the thing, in plain words a new reader understands. Avoid jargon, internal nicknames and acronyms nobody outside the work would know.
- Outcome statements ("X works", "Y is complete", "tests pass") do not belong in a title. Put them under Acceptance criteria.
- No labels or codes: `M1`, `G3`, `P4`, `R-A`, `Wave 1`, `Milestone 3`, `v1`-style shorthand, ticket keys (`PROJ-123`), bracketed tags, model or harness names. 876 Projects shows keys, order and tags separately.
- No type prefixes ("Audit:", "Gap:", "Research:", "Feature:"). Use the record type. The one exception is `OPEN:` for an open Decision (see [delivery-lifecycle.md](delivery-lifecycle.md)).
- Only plan phases are numbered: "Phase 1", and child Briefs "Phase 1a". Files follow `NN-slug.md`, `NNa-slug.md`, `Dnn-slug.md`.
- A heading in a planning folder that will become a record is written as its final title.

## By record type

| Type          | Title is                                          | Example                                           |
| ------------- | ------------------------------------------------- | ------------------------------------------------- |
| Goal          | A short noun phrase for the result                | Per-app sign-in rules                             |
| Milestone     | A delivery checkpoint, named by what is delivered | Console security screens                          |
| Phase         | "Phase N" is a field; the name is the workstream  | Sign-in policy settings                           |
| Bug           | The component plus the wrong behaviour            | Completed workers keep stalled status             |
| Feature       | The capability                                    | Invoice payment reminders                         |
| Enhancement   | The existing capability plus the change           | Customer list filters by balance                  |
| Refactor      | The code area plus what changes shape             | Billing client split into typed modules           |
| Research      | The question investigated                         | How other invoicing apps handle recurring billing |
| Documentation | The page or topic written                         | Webhook signing guide                             |
| Testing       | The behaviour covered                             | Journeys for app sign-in policies                 |
| Task          | A verb plus the deliverable                       | Rotate the Resend API key                         |
| Brief         | The assignment, never prompt text                 | Write the engineering writing standards           |
| Report        | The work done                                     | Engineering writing standards written             |
| Decision      | The subject decided; `OPEN:` while unresolved     | Where record templates live                       |

## Wrong and right

| Wrong                                       | Right                                     | Why                                    |
| ------------------------------------------- | ----------------------------------------- | -------------------------------------- |
| M1 CRUD completeness                        | Resource create, edit and delete coverage | Label removed; names the work          |
| Audit: customers CRUD                       | Customer create, edit and archive         | No prefix; names the capability        |
| Invoice v1                                  | 876 Invoice first release                 | No version shorthand                   |
| Requests are complete                       | Remaining Requests module work            | Names the work, not a completion claim |
| Portal post pages tests pass                | Failing portal post page tests            | Names the failure, not the result      |
| Document templates and personalization work | Document templates and personalization    | Drops the outcome word                 |
| Fix the thing where workers stay stalled    | Completed workers keep stalled status     | Component plus wrong behaviour         |
