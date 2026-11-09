# Vocabulary change

Installs into: the `brief` entry in `sdk/src/vocabulary.ts`, then regenerate `docs/projects/modern-work-vocabulary/terminology.md` with `pnpm tsx scripts/generate-projects-vocabulary.ts > docs/projects/modern-work-vocabulary/terminology.md`. Bump `VOCABULARY_VERSION` only if the vocabulary module's tests require it for a definition change; record what you did. Phase 07.

---

| Field             | Current                                                                         | New                                                                                                                                            |
| ----------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `definition`      | A bounded instruction assigned to an Execution.                                 | A bounded, reusable assignment. Each Execution assigned to it is one attempt; retries reuse the Brief.                                         |
| `agentDefinition` | Brief is the input to an Execution; avoid "goal" in Brief copy (use objective). | Brief is the input to an Execution; a retry is a new Execution on the same Brief, not a new Brief. Avoid "goal" in Brief copy (use objective). |

No other term changes. Agent-facing text says "attempt on a Brief" for an Execution assigned to a Brief; an unqualified "attempt" is avoided because Run is defined as "One implementation attempt for an Issue."
