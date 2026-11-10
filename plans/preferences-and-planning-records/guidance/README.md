# Agent-facing text for the preferences and planning records run

Written by the orchestrator in Phase 00 (D17). Workers install every text here **verbatim**. They interpolate only `{placeholders}`, and they never write, shorten or "improve" agent-facing text. If a worker needs text that is not here, it writes `TODO(guidance): <purpose>` in code and lists it under "Not done" in its report; the orchestrator writes the text here and installs it during review.

Agent-facing text means anything an AI agent reads: MCP instructions and defaults, guidance seeds, templates, preference texts, harness and model guides, tool and parameter descriptions, error messages, notices, hook lines, prompts.

## Install map

| File                                               | Installs into                                                                                                                        | Live-editable later           | Phase    |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- | -------- |
| `orchestrator-defaults.md`                         | `ORCHESTRATOR_INSTRUCTIONS` in `sdk/src/guidance/agent-instructions.ts` (the seed `projects/orchestrator-defaults` imports it)       | seed: yes; startup copy: no   | 03a      |
| `worker-defaults.md`                               | `WORKER_INSTRUCTIONS` in `sdk/src/guidance/agent-instructions.ts` (seed `projects/worker-defaults` imports it)                       | seed: yes; startup copy: no   | 03a      |
| `templates.md`                                     | New seed array `templates` in `sdk/src/guidance/seed-templates.ts`, kind `template`; section data in `sdk/src/guidance/contracts.ts` | yes                           | 03a, 03b |
| `preferences.md`                                   | Seed array `preferences` in `sdk/src/guidance/seed.ts` (kind `preference`, organization scope)                                       | yes                           | 03a      |
| `harness-guides.md`                                | New seed array `harnessGuides` in `sdk/src/guidance/seed.ts` (kind `harness-guide`)                                                  | yes                           | 03a      |
| `model-guides.md`                                  | **Not seeded.** Created in Console → Server Guidance (Cloud) after Phase 13 deploys (D15)                                            | yes (Cloud only)              | after 13 |
| `tools.md`                                         | MCP tool and parameter descriptions                                                                                                  | no (MCP release)              | 01–12    |
| `errors.md`                                        | `apps/api/src/http/errors.ts` messages for new codes                                                                                 | no (API release)              | 01–09    |
| `runtime-text.md`                                  | MCP result lines, `brief_context` Markdown blocks, notices, CLI lines, the Codex goal prompt line                                    | no (release of the component) | 01–09    |
| `docs/architecture/editions-feature-map.md` (repo) | Written directly by the orchestrator in Phase 00; Phase 14 adds the test that keeps it equal to the typed map                        | n/a                           | 00, 14   |
| `AGENTS.md` (repo)                                 | One routing row, written directly by the orchestrator in Phase 00                                                                    | n/a                           | 00       |

## Rules for installing

1. Copy text exactly, keeping sentence boundaries and line breaks. Keep code fences out of installed strings unless the text shows them.
2. Defaults are written for the feature filter (`filterFeatureInstructions`, `sdk/src/guidance/delivery.ts`). When an organization disables a feature, every sentence mentioning it is dropped. Each rule therefore stands in its own sentence. Never merge sentences when installing.
3. Never use numbered lists in defaults (the filter splits on `. `).
4. Cards are at most 120 words (summary + rules). Every card here is already within the limit.
5. The bundled `*_INSTRUCTIONS` constants and the seeded `projects/*-defaults` bodies must stay identical (the seed imports the constants).
6. Error codes are API/MCP `code` values (`projects/<kebab>`). Messages may contain `{placeholders}` filled by `getError(code, { … })`.
7. Never put the words listed as trigger keywords in `harness-guides.md` §Trigger words into any installed text.
