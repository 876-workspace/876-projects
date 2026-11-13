---
id: D06
status: accepted
date: 2026-11-13
---

# D06: Three depth levels, set by organization preference

## Context

The owner: some organizations "might just want basic documentation of how the feature works"; "for our documentation purposes documentation has to be extensive".

Today there is one level. `DOCS_RULES` (`sdk/src/docs-rules.ts`) create the same requirements for everyone, every template field is `required: true`, and the preference catalog (`sdk/src/preferences/catalog.ts`) has no documentation key. The product module `documentation` (`sdk/src/product/modules.ts`) turns the whole feature on or off.

## Decision

- New preference `docs.depth`: `basic`, `standard` (default), `extensive`. Organization, team and project scope. Enforced, because `docs_check` applies it. Text in `guidance/agent-text.md` §1.
- A level decides three things (`guidance/documentation-standard.md` §5):
  1. **Which pages a change requires.** Every docs rule gains `minDepth`. `docs_check` drops rules above the resolved depth.
  2. **Which fields a page needs.** Every template field gains `level`: the lowest depth at which it is required. `DocsTemplateField.required` is replaced by `level`.
  3. **Whether an exhibit is expected.** Only at `extensive`, and only where the template lists one.
- `basic` requires `overview` and `feature` pages only, with their basic fields. `standard` is today's contract and behaviour rules. `extensive` adds `workflow`, `ui-surface`, `permissions`, `quickstart` and `runbook` requirements and every field.
- A lower level never forbids more. An agent may publish any page at any level.
- The module switch stays the on/off. With the module off, no depth applies.
- 876's own organization sets `extensive` in its preferences. No code is Cloud-specific.
- The resolved depth is recorded on the Run with its other preference snapshots, so a Run is judged by the depth it started with.

## Why

One setting a person can understand ("how much do you want written?") that maps exactly onto the two things the engine already has: rules and template fields.

## Rejected

- Per-kind switches (a setting per page kind): twenty-seven settings nobody will tune.
- Depth per Project type: the Project scope of the preference already allows it where needed.
- Making `extensive` the default: it multiplies the writing on every change for organizations that did not ask for it.
