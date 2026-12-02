<!-- 876:shared slug=projects/templates revision=1 sha256=38fff22ce1f8550e8652823e73aa4eba06d8bdb038b82df9cee2216436ab2bb9 — edit in 876 Projects, not here -->
# Templates for 876 Projects records

**Read when:** creating a record, planning-folder file or pull request description: Issue, Goal, milestone, Plan, phase, Brief, Report, Decision, handoff, update, research item, audit or UI specification.

**Skip when:** the record already exists and you are only changing its status.

Headings are available sections, not boilerplate. Include a section only when it has content. Conventions are in [writing.md](writing.md); titles are in [titles.md](titles.md).

## Issues

A simple Issue is a sentence or two with no headings. Add sections only as needed.

| Type          | Available sections                                                                        |
| ------------- | ----------------------------------------------------------------------------------------- |
| Bug           | Summary, Steps to reproduce, Expected behaviour, Actual behaviour, Impact, Environment, Screenshots (UI bugs) |
| Feature       | Problem or use case, Proposed capability, Alternatives considered, Context                |
| Enhancement   | Current behaviour, Proposed change, Context                                               |
| Refactor      | Current structure, Target structure, Constraints                                          |
| Research      | Question, Scope, Output expected                                                          |
| Documentation | Topic, Audience, Sources                                                                  |
| Testing       | Behaviour to cover, Gaps today                                                            |
| Task          | Objective, Requirements                                                                   |

Any Issue may add Acceptance criteria (checkbox list of outcomes) and Out of scope.

## Goal

Summary (one paragraph: the result and who it is for), Success measures, Out of scope.

## Milestone

What is delivered, Acceptance criteria.

## Plan

Summary, Decisions, Phases (one line each), Risks, Verification.

## Phase

Workstream, Scope, Dependencies, Acceptance criteria.

## Brief

Objective, Scope, Requirements, Constraints, Out of scope, Verification, Deliverables.

## Report

Summary, Changes, Changed files, Verification, Deviations, Known limitations, Follow-up actions.

Verification is a table:

| Check                | Result                      |
| -------------------- | --------------------------- |
| `pnpm check:instructions` | Passed                 |
| `pnpm test` (scoped) | Not run: needs a database   |

Variants:

- **Fix report:** Summary, Cause, Fix, Changed files, Verification, Known limitations.
- **Review report:** Summary, Findings (severity, file, issue), Verification, Follow-up actions.
- **Research report:** Question, Findings, Sources, Recommendation, Open questions.
- **Interrupted report:** Summary of what finished, What remains, Changed files so far, Verification run, Follow-up actions.

## Decision

Context, Decision, Rationale, Alternatives considered, Consequences.

## Pull request

Summary (what changed and why, in a few sentences), Verification (table of checks and results), Notes (known limitations, follow-up actions, screenshots for UI changes). Delete Notes when empty. Title rules are in [git-and-releases.md](git-and-releases.md).

## Handoff

Current state, Completed, Outstanding, Active executions, Verification, Blockers, References, Resume steps. Resume steps are commands or actions a new owner can run without asking.

## Project or Goal update

Health (on track, at risk or off track), Progress, Risks and blockers, Next steps.

## Research

Objective, Questions, Sources, Findings, Recommendations, Limitations.

## Audit

Scope, Method, Findings, Evidence, Remediation. Give every finding a severity and one label: confirmed, suspected or unverified. Back each with `file:line` or other evidence. Mark a finding unverified when you did not reproduce it.

## UI specification

Overview, User flow, Layout, States, Interactions, Responsive, Accessibility, References, Acceptance criteria.
