# Phase 8: Why it is this way (index)

A Docs page of a Software Entity shows the Decisions that govern it, the background those Decisions cite, and the Runs that changed it, and a phase draft carries each worker's explanation of how the result works.

## Decisions that apply

- **D13**: "`decisionTargetTypeSchema` gains `plan-document`; the relation is `supports`… The Docs reader gains one panel on entity pages, 'Why it is this way'… The panel reads existing data… The only new data is the `plan-document` reference target… No automatic writing of pages from records."
- **D14**: "`phase_docs_draft` includes the walkthrough of each completed report in the phase, under the heading 'How it works now', ahead of the changed paths."
- **D12**: documents are never delivered to workers; a reader without access to the Plan does not see a document's body.

## Child briefs

| Brief | What | Worker |
| ----- | ---- | ------ |
| `08a-decisions-cite-plan-documents.md` | The reference target `plan-document`, validated and access-checked | **Sonnet, effort medium** |
| `08b-phase-draft-walkthrough.md` | `phase_docs_draft` returns "How it works now" | Gemini Flash High |
| `08c-why-panel.md` | One read for the panel, and the panel in the reader | Gemini Flash High |

Order: 08a, 08b, 08c.

## Done when

An entity governed by a Decision that cites a research document shows the Decision, the document under "Background", and the Runs that changed it; a reader without access to the Plan sees the document's title and no body; `phase_docs_draft` of a phase with two completed reports contains both walkthroughs.
