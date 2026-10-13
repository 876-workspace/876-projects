# Projects vocabulary agent evals

Provider-neutral graded scenarios for the generated Projects vocabulary
instructions (`agentVocabularyBlock`, vocabulary v4). Root pastes the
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
`projectMilestone`, and no `milestones` alias for steps exists. A response
that uses or expects the alias fails the `run-step-vs-milestone` rubric.

## Grading

- One prompt per case; grade each `rubric` item pass/fail against the answer.
- A case passes only if every rubric item holds. No partial credit.
- This directory ships cases and rubrics only. It claims no human
  comprehension result and records no model scores; root records graded
  outcomes separately.
