# Phase 9: Views (index)

Three views the reader generates from stored records. No agent writes any of them.

## Decisions that apply

- **D12**: one organization-level System map of every Application the reader can read, with Services, Packages and relations, including relations across Projects; entities the reader cannot read are not listed.
- **D13**: "What changed" per Application, from completed Runs and their reports; no new stored data.
- **D14**: "Undecided" per Project, and one action that creates a proposed Decision with a `governs` reference.
- **D01**: no layers. **D17**: nothing here blocks work.

## Child briefs

| Brief | What | Worker |
| ----- | ---- | ------ |
| `09a-system-map.md` | The organization's System map: one API read and one page | **Sonnet, effort medium** (access across Projects) |
| `09b-what-changed.md` | "What changed" for an Application | Gemini Flash High |
| `09c-undecided.md` | "Undecided" for a Project and "Propose a decision" | Gemini Flash High |

Order: 09a, 09b, 09c.

Needs the definitions plan's Phase 4 (relations across Projects) for 09a and its Phase 8 ("How it works now" in `phase_docs_draft`) for 09b.

## Done when

The System map lists applications from two Projects and a relation between them, and a reader without access to one of them sees "In another project"; "What changed" lists a completed Run with its explanation and pages; proposing a decision on an undefined rule puts a proposed Decision in the decision inbox with a `governs` reference to the rule's entity.
