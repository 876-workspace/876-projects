# Phase 3: Information contracts, templates and new default texts

Size: M (child briefs 03a–03c). Wave 1. Depends on Phase 00 (texts written) and 02a (the `model-guide` kind exists for the feature-filter exemption).

## Goal

Every 876 user gets the document templates, preference texts, Codex goal guide and new orchestrator and worker defaults as server guidance. Reports are checked against an information contract that names required content, not fixed headings, and the check never blocks.

## Context (verified 2026-11-09)

- `sdk/src/brief-kind.ts`: `briefKindSchema` (research, design, plan, implementation, review, verification, other), `reportContractSchema = { kind, requiredSections: string[], artifactType, description? }`, `reportContract(kind)` (fixed heading names per kind), `RECOVERY_REPORT_CONTRACT_DESCRIPTION`. Exported through `@876/projects/contracts`.
- Consumers of `reportContract`:
  - `apps/api/src/modules/delivery/delivery.context-service.ts:725` (`reportContract: reportContract(serializedBrief.kind)` in brief context);
  - `sdk/src/delivery-brief.ts:331` (the line `- Required sections: …` in the formatted Brief).
- `apps/api/src/modules/delivery/delivery.report-service.ts` `createExecutionReport(organizationId, executionId, body)` derives `kind` from `body.kind` or the Brief kind, and returns `{ data: serializeExecutionReport(row) }` at two points (~295 and ~381).
- Seeds: `sdk/src/guidance/seed.ts` (`guides`, `defaults`, `cards`, `troubleshooting`, `preferences` arrays mapped into `systemGuidanceSeed`); `sdk/src/guidance/agent-instructions.ts` (`WORKER_INSTRUCTIONS`, `ORCHESTRATOR_INSTRUCTIONS`, imported by the seed for `projects/*-defaults`).
- Feature filter: `sdk/src/guidance/delivery.ts` `mentionsDisabledFeature`. `featureWords.goals = /\bgoals?\b/i` matches **any** "goal". The MCP applies it to resolved cards (`mcp/src/guidance-tools.ts` ~149) and to `guidance_get` bodies (~210, ~226, ~274). Templates (a `## Goal` brief section) and harness guides (Codex goals) would be hidden whenever an organization disables Goals.

## Decisions that apply

- **D08**: "Templates (guidance `kind: template`) define sections `{ key, heading, synonyms, use, when?, purpose }` … Headings are free … A shared completeness evaluator reports … as non-blocking findings. Nothing is failed or relaunched for format, and recovery reports count as 'unavailable, not passed'."
- **D09**: the seed `harnesses/codex/goal`.
- **D17**: texts come verbatim from `guidance/`, and the new orchestrator and worker defaults replace the old ones (they apply to every 876 user).
- Clean cut: `reportContract`'s `requiredSections` is replaced, with no alias.

## Target behaviour

- `sdk/src/guidance/contracts.ts` holds the template data (verbatim from `guidance/templates.md`), `RECOVERY_REPORT_SECTIONS`, zod schemas for sections and findings, `findTemplate`, `renderTemplateBody`, `reportTemplateForKind`, and `evaluateReport`.
- `reportContract(kind)` returns `{ kind, template, sections, artifactType, description? }`.
- Seeds:
  - templates as `templates/<key>` (kind `template`);
  - preference texts (four entries);
  - `harnesses/codex/goal` (kind `harness-guide`, applicability from `guidance/harness-guides.md`);
  - new `WORKER_INSTRUCTIONS` and `ORCHESTRATOR_INSTRUCTIONS`.
- Feature filter: kinds `template`, `harness-guide` and `model-guide` are exempt from text filtering in the MCP (cards and bodies).
- `createExecutionReport` adds `findings` to the returned report: `{ code, sectionKey?, text }[]`. The MCP prints them as one paragraph (`runtime-text.md` §3).
- The brief context's formatted `## Report Contract` block uses the new lines (`runtime-text.md` §9).

## Child briefs

| Brief | What                                                                                                  | Worker |
| ----- | ----------------------------------------------------------------------------------------------------- | ------ |
| 03a   | SDK `contracts.ts`: data, render, evaluator; `reportContract` replacement; brief text lines           | Gemini |
| 03b   | Seeds and defaults: templates, preferences, harness guide, new instructions; feature-filter exemption | Gemini |
| 03c   | API findings on report create; SDK report schema; MCP findings paragraph                              | Gemini |

## Done when (phase)

All three child briefs are accepted. The seed test proves every template, preference text and the Codex guide exist with the exact strings. The evaluator tests prove that synonyms satisfy required sections, that unknown headings are allowed, and that recovery reports produce no findings.
