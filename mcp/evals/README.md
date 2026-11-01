# Projects vocabulary agent evals

## Visual Plan authoring

`visual-plan-cases.json` contains ten conflicting-rule briefs. Run each in at
least two harnesses with source and raw JSON, recording first-write validity,
repair rounds, tokens, section order, forbidden content, and decorative exhibits.
Grade every rubric item and keep actual results separate from the cases. Check a
source file offline with `pnpm exec tsx -C projects-source mcp/evals/check-source.ts path/to/source.md`.
This checks compilation and RichDoc validation, not server authorization or normalization.

Provider-neutral graded scenarios for the generated Projects vocabulary
instructions (`agentVocabularyBlock`, vocabulary v5). Root pastes the
read-only eval prompt into two CLI harnesses (Muse, OpenCode) and grades the
returned JSON answers against the rubric in `vocabulary-cases.json`.

## Files

- `vocabulary-cases.json` — 10 cases. Each case has `id`, `prompt`,
  `intendedBehavior`, and `rubric` (every item must hold for a pass).
- The eval prompt lives at `.876/delivery/reports/vocabulary-agent-eval-prompt.md`
  (gitignored projection): generated instructions plus case prompts, JSON
  answers `{id, answer}`, no tools, no mutations.

## Breaking vocabulary only

These cases encode the full breaking update. There is no legacy alias
expectation: run-local stages are `steps`, planning results are
`goal`, and no `goals` alias for steps exists. A response
that uses or expects the alias fails the `run-step-vs-goal` rubric.

## Grading

- One prompt per case; grade each `rubric` item pass/fail against the answer.
- A case passes only if every rubric item holds. No partial credit.
- This directory ships cases and rubrics only. It claims no human
  comprehension result and records no model scores; root records graded
  outcomes separately.
