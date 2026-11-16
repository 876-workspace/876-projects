# 876 Projects: Visual Plans and Exhibits (revised implementation plan)

Repository: `876-workspace/876-projects`, reviewed at `main` commit `141ea96`.
Date: 2026-11-01. Status: proposed. It replaces "Native Plan Artifacts & Interactive Plans".

**Rule: agents describe the plan and its data. 876 Projects owns the page.**

**Implementation status, 2026-11-01:** Phases 0 to 8 are built on `feature/visual-plans`. Phase 9 (live aggregate bindings) is not built, because it depends on real need after Phase 6. Authoring results are in `mcp/evals/README.md`.

Plan evidence basis: code reading and fetched sources only, before implementation.

---

## Part 1. What the adversarial review changed

### Problems that would have broken the original plan

| #   | Original plan                                                                      | What the code shows                                                                                                                                                                                                                                                                                                         | Change                                                                                                          |
| --- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 1   | Native artifacts plug into React renderers (D2, S10)                               | The plan reader has no React block path. `RichDocReader` injects `richDocToStaticHtml` output with `dangerouslySetInnerHTML` (`src/features/richdoc/reader.tsx`). Only references and sandboxed artifacts hydrate afterwards.                                                                                               | The first task is a mount point for React in the reader. See Decision 3.                                        |
| 2   | Existing blocks already look useful, so register them first (S36)                  | `architecture`, `timeline` and sequences render as lists, and `mermaid` renders as source in `<pre>` (`sdk/src/richdoc/html.ts:221`). A registry over these changes nothing the user can see.                                                                                                                               | Make the existing blocks look good first. No schema change is needed, and agents can already write them.        |
| 3   | Bump the RichDoc version for the new block (S18)                                   | `validateRichDoc` rejects any version but the current one (`validate.ts`). The web reader, plan writes and plan export all validate before migrating (`format.ts`, `plans.content.ts`, `plan-export.render.ts`). A bump would make every stored v1 plan fall back to Markdown in the web reader and return a 500 on export. | No version bump. An added block is additive, and v1 documents stay valid.                                       |
| 4   | Agents call `projects_write resource plan action create` after listing artifacts (S37)                            | Plan write tools are orchestrator-only (`tool-policy.ts:289, 359-365`). A default-profile agent must first switch with `projects_session update(role="orchestrator")` (`mcp/README.md`). Plan mutations can also need documentation authorization (`work-authorization.ts:100`).                                                     | The guidance and the flow include this step.                                                                    |
| 5   | The custom artifact path remains available as the escape hatch (D6)                | `plan_artifact_*` has no `MCP_TOOL_POLICY` entry, so it is reachable only on the `full` profile. Orchestrators cannot use it.                                                                                                                                                                                               | Add policy entries before any guidance recommends it.                                                           |
| 6   | Agents submit RichDoc JSON (S37)                                                   | Each paragraph needs an ID and an inline node array (`sdk/src/richdoc/fixtures.ts:85`). `projects_write resource plan action update` also replaces the whole document, up to 524,288 bytes.                                                                                                                                                                | Add a compact authoring input and block-level patches. See Decisions 4 and 6.                                   |
| 7   | Agent supplies `fallback` text (D5)                                                | The server already generates the Markdown body from the document. An agent-written fallback costs tokens and can disagree with the data.                                                                                                                                                                                    | The server generates the projection from the data at write time.                                                |
| 8   | Add `PlanApproval` and four other review models (S11)                              | Tool text says "No approval gate" (`planning-tools.ts:294`), and no plan comments or reviews exist. No path exists for sending feedback to an agent.                                                                                                                                                                        | One non-gating `PlanFeedback` model, preceded by a copy-as-prompt step.                                         |
| 9   | Reviewer text flows back to agents (S13)                                           | `projects_read resource plan` returns the body raw (`planning-tools.ts:254`). `delimitUntrusted` is used only in coordination tools (`coordination-tools.ts:30`).                                                                                                                                                                              | Wrap all plan text, exhibit strings and feedback when returning them to agents. Feedback writes are human-only. |
| 10  | `project.delivery`, a "Plan Maker", `src/features/plans` (S5, S9, S22)             | No `Delivery` model exists: delivery is Run, Execution and DeliveryEvent. No plan maker exists; authoring is `plan-form.tsx`. `src/features/plans` does not exist; the UI lives in `src/features/collaboration/components` and `src/features/projects/plans`.                                                               | Use the real names and paths.                                                                                   |
| 11  | Charts use the existing design system (S24)                                        | `--chart-1..5` are greys (`src/components/ui/styles.css:171`). Recharts appears only in UI demo components.                                                                                                                                                                                                                 | A validated categorical palette is a required task.                                                             |
| 12  | "The renderer computes layout" (S6)                                                | No mermaid, elk, dagre, xyflow, shiki, diff viewer, virtualization or TanStack Query dependency is installed.                                                                                                                                                                                                               | Choose the layout dependency now. See Decision 8.                                                               |
| 13  | Render old artifacts with "a reasonable window" of old renderers (S19)             | Stored revisions are immutable and are never rewritten. A window would eventually break history.                                                                                                                                                                                                                            | Keep every schema and upcaster permanently, with one current renderer per exhibit.                              |
| 14  | Inline `data: JsonValue` now, `{mode: binding}` later "without breaking" (D5, S14) | These shapes conflict: `data` would change from values to a wrapper.                                                                                                                                                                                                                                                        | `data` stays values. Add an optional sibling `binding` later.                                                   |
| 15  | Schema-driven `simulation.*` and `explainer.anatomy` (S5)                          | A real simulator needs formulas, which means an expression language. Anatomy's value is an invented machine, bespoke geometry and a screenshot audit (its `SKILL.md`), and no schema can hold that.                                                                                                                         | Native tier gets discrete scenarios and steps only. Anatomy-class work goes to the sandbox tier.                |

### Scope cuts

- V1 goes from about 27 artifacts to **8 new exhibits plus upgrades to existing blocks**.
- `layout.hero` and `layout.summary` are dropped. The Plan title and first section are page chrome, owned by 876. `callout` already exists.
- MCP adds **one new tool, not three**. The list folds into `projects_read resource planning_capability`, and validation becomes `dryRun` on existing tools.
- `emphasis`, `full` width, tabs and accordions are dropped, because they invite agents to do layout.
- Product telemetry (S28) is deferred. No product event layer was found. Start with server counts of validation failures.

---

## Part 2. Naming

"Artifact" and "Interactive" are both taken. `PlanArtifact`, `GuidanceArtifact`, `AgentTraceArtifact`, `src/features/artifact`, `plan_artifact_*` and the delivery artifact strip all use "artifact". `interactive-html`, `interactiveHtml` and the "Interactive artifact" menu item all mean the sandbox. "Native Artifact" next to `plan-artifacts` would confuse people and agents, and `src/features/artifacts` would differ from the existing folder by one letter.

**Decision: exhibits are data, artifacts are code.**

| Concept                     | Name                             | Notes                                                                                                                         |
| --------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Saved object                | **Plan**                         | Unchanged, no new type                                                                                                        |
| Typed, 876-rendered element | **Exhibit**                      | Zero hits for the word in `src`, `sdk/src`, `mcp/src` and `docs`. It means evidence for a claim, which is the authoring rule. |
| Generated sandboxed code    | **Artifact**                     | Existing term and existing runtime. No rename or migration.                                                                   |
| A plan with exhibits        | **Visual Plan**                  | Product language only, never stored                                                                                           |
| Agent guidance              | **`projects/planning-exhibits`** | New guide                                                                                                                     |
| Agent-visible list          | **Exhibit catalog**              |                                                                                                                               |
| Human response on a plan    | **Plan feedback**                | "Review" already means PR review                                                                                              |

- Agents treat "interactive plan", "visual plan" and "HTML plan" as requests for a Visual Plan. They write a real HTML file only if the user explicitly asks for a file. "Plain markdown" means Markdown with no exhibits.
- The runner-up was "Figure". It suggests a static image, so charts with interaction would read oddly.
- UI copy should mostly say the concrete thing ("Chart", "Flow"), so most users never need to learn "Exhibit".

**ID changes:** `software.*` becomes `code.*` (Software Entity already exists). `project.delivery` becomes `run.progress`. `github.pull-request` becomes `pr.status`. `planning.*` entries stay under their existing block names.

---

## Part 3. The revised plan

### 3.1 Decisions

**Decision 1: RichDoc stays canonical.** Plans remain `markdown | richdoc`. There is no `contentFormat: html`, no stored mode and no `presentation` parameter. A plan is visual because it contains exhibits. The payload sketches using `{type:'hero'}` and `{type:'markdown'}` are invalid and are dropped.

**Decision 2: one new block type, no version bump.**

```ts
{
  id: string,
  type: 'exhibit',
  data: {
    exhibit: 'chart.bar',
    version: 1,
    data: { /* validated by this exhibit's schema */ },
    caption?: string,
    evidence?: {
      kind: 'measured' | 'estimated' | 'illustrative',
      source?: string,
      asOf?: string,
    },
    width?: 'content' | 'wide',
    projection: { title: string, text: string }, // server-generated
  }
}
```

- `evidence` is rendered in the caption. An invented number has to be labelled "illustrative" on the page. It is optional, so user rules against estimates are unaffected, and guidance requires it only for quantitative exhibits.
- `projection` is computed on write, and any agent-supplied value is overwritten. It survives if a renderer is ever removed.
- Key order in `data` is canonicalized on write, because `diffRichDocs` compares with `JSON.stringify` (`diff.ts`).
- Old SDK readers will reject the new block with `richdoc/unknown-block-type`, as designed. The web falls back to the stored Markdown body.
- Deploy server and web before MCP, since `planningCapabilities` is bundled into MCP from the SDK. An older MCP simply won't advertise exhibits and passes `content` through unchanged.

**Decision 3: mount React onto static HTML.** Keep the static reader and hydrate the exhibits. This is the existing pattern (`use-reader-enhancements.ts`, `artifact-enhancer.tsx`).

1. `html.ts` emits `<figure data-exhibit="chart.bar" data-block-id="…">` containing an accessible static projection (a table for charts, a list for flows), with reserved space to avoid layout shift.
2. A new `ExhibitEnhancer` mounts the client component, reading `data` from the validated document rather than from the DOM.
3. Each renderer is lazy-loaded by exhibit ID. Plans with no exhibits load no chart code.

This keeps server rendering, printing, export and no-JS reading working from one path. The same mount also upgrades existing blocks.

**Decision 4: Markdown is an authoring input, never the storage format.** This answers the original "should we use Markdown?" question. Add a `source` input to `projects_write resource plan action create`, `projects_write resource plan action update` and `projects_write resource issue_plan action update`: Markdown plus typed fences that the server compiles into canonical RichDoc.

````markdown
## Review lifecycle

The review stage is where work stalls.

```exhibit diagram.flow
{ "nodes": [{"id":"pr","label":"Pull request"},{"id":"checks","label":"Checks"}],
  "edges": [{"from":"pr","to":"checks"}] }
```
````

- It extends a path that already exists: the importer turns ` ```mermaid ` fences into blocks (`markdown-import.ts:402`) and generates IDs.
- The same fence covers existing blocks (` ```exhibit timeline `), so agents don't need to know which are new. The catalog records the carrier.
- Prose stays cheap, and each exhibit is a small JSON object that validates and fails independently, with errors reported by line and block.
- Raw `content` JSON remains accepted.
- Phase 3 measures both inputs. If `source` shows no benefit, remove it.

**Decision 5: strict on write, tolerant on read.** Registry validation never runs on the read path, because `parseStoredRichDoc` returns null on any failure and one bad exhibit would downgrade the whole plan.

| Path  | Unknown exhibit ID     | Invalid `data`                        |
| ----- | ---------------------- | ------------------------------------- |
| Write | Reject with all issues | Reject with all issues                |
| Read  | Show `projection`      | Show `projection` for that block only |

`prescanBlocks` gains depth, node-count and string-length caps for `data`, applied before Zod parsing. Budgets are per exhibit (see 3.3). The block is excluded from comments automatically, because `RICHDOC_COMMENT_BLOCK_TYPES` is an allowlist.

**Decision 6: one catalog, served by the server.**

```text
sdk/src/exhibits/
  contracts.ts      id, version, carrier ('block' | 'exhibit'), summary, whenToUse,
                    whenNotToUse, schema, examples, upcast, toText, toMarkdown, toStaticHtml
  catalog.ts
  definitions/      charts.ts  diagrams.ts  code.ts  work.ts
src/features/exhibits/
  exhibit-enhancer.tsx   renderers/
src/server/modules/plans/
  plans.content.ts       registry validation, source compile, projection, normalization
mcp/src/planning-tools.ts
```

- The catalog is one table keyed by exhibit ID, so a new exhibit needs no new switch cases. Adding the block itself touches `schema.ts`, `validate.ts`, `text.ts`, `html.ts`, `markdown-export.ts`, `markdown-import.ts`, `fixtures.ts`, tiptap `convert.ts`, `fields.ts`, `nodes.ts`, `nodeviews.tsx` and tests, once.
- Existing blocks get catalog entries as metadata only. **Their switch statements are not refactored.**
- `describe` goes through a server route with MCP as an adapter, as `AGENTS.md` requires. Otherwise a stale MCP could describe a schema the server rejects.

MCP surface changes:

| Change                                       | Detail                                                                                                                                                                                                    |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `projects_read resource planning_capability`                  | Adds `exhibits: [{id, version, summary}]`, kept compact with a test-enforced size limit                                                                                                                   |
| New `projects_read resource plan_exhibit` with `{ids: string[]}` | Returns JSON Schema, usage rules and one example for each. Orchestrator and worker profiles, with `MCP_TOOL_POLICY` entries. Not on the agent profile, which is pinned at 30 tools and 40,000 characters. |
| `dryRun: true` on plan writes                | Replaces `plan_content_validate`. Same code path, so it cannot drift                                                                                                                                      |
| Return all issues                            | Write errors currently return only `issues[0]` (`plans.content.ts`). Return every `{code, message, path, blockId}`                                                                                        |
| `contentPatch` on `projects_write resource plan action update`              | `[{op: 'insert'                                                                                                                                                                                           | 'replace' | 'remove', blockId, after?, block?}]`, guarded by `expectedRevisionId` |
| `plan_artifact_*` policy entries             | Reach orchestrators (problem 5)                                                                                                                                                                           |
| Field descriptions                           | `content` has no description on `projects_write resource plan action create` or `projects_write resource plan action update`. Point it to the guide                                                                                                                     |

**Decision 7: guidance describes representation, never method.** New seed guide `projects/planning-exhibits` in `sdk/src/guidance/seed.ts`, plus a one-line pointer in the planning card. It does not go in `AGENT_INSTRUCTIONS`, which is capped at 300 words.

Precedence matches the existing server instructions rather than creating a new order:

```text
The agent's own instructions (user, CLAUDE.md, AGENTS.md, repo)
  > organization and project guidance (projects_read resource guidance)
  > projects/planning-exhibits
```

The guide contains:

1. **Non-override rule.** "Your planning rules decide what the plan contains and how it is organized. This guide only decides how information can be shown. Never drop, rename or reorder a required section to fit an exhibit, and never add content your rules forbid."
2. **Plan mode stays separate.** A harness plan mode is not a Projects Plan (`sdk/src/vocabulary.ts:81`). Create one only when asked or when your rules say to.
3. **Claim first.** For each claim, ask what would prove it, then choose the simplest form:

   | The claim is about                    | Use                           |
   | ------------------------------------- | ----------------------------- |
   | Anything prose handles                | Prose                         |
   | Exact values across items             | `table`, `comparison`         |
   | Magnitude or ranking                  | `chart.bar`                   |
   | Change over time                      | `chart.line`                  |
   | Share of a whole, up to 6 parts       | `chart.pie`                   |
   | Steps, routing, dependencies          | `diagram.flow`                |
   | Valid states and transitions          | `diagram.states`              |
   | Implementation surface                | `code.file-tree`              |
   | Exact code change                     | `code.diff`, `code-reference` |
   | A choice for a human                  | `decision` with options       |
   | An input that changes the conclusion  | `model.scenarios`             |
   | A novel mechanism no exhibit can show | Sandboxed artifact            |

4. **Rejection rules.** No chart with fewer than 3 values. No exhibit that repeats the adjacent prose. Label invented numbers `illustrative`. Keep current and proposed state distinct. Omit a section with no real content rather than padding it (from Anthropic's `project-artifact`: "Never ship an empty tab").
5. **Optional recipes, clearly labelled as optional.** Implementation plan (milestones on a timeline, data-flow diagram, inline mockups, risky code, risk table: from Thariq's gallery, `16-implementation-plan.html`). Option comparison (N approaches with a tradeoff on each). Status refresh (re-gather live state, report only what changed, from `project-artifact`).
6. **Tool steps.** Become orchestrator if needed, read capabilities, describe only chosen exhibits, inspect the repository, write with `dryRun`, fix all issues, write for real, then give the user the page URL.

**A durable user preference needs no new setting.** "I no longer want Markdown plans" goes in the user's own instructions or org and project guidance, which already outrank this guide.

**Decision 8: rendering choices.**

- **Charts:** bespoke schemas on Recharts 3.10.1, adapted from the existing demo components. Vega-Lite is rejected for the common set. Its grammar is much larger to validate and theme, and it would need locking down against URL data loading. Revisit it only if long-tail charts are in demand.
- **Flow and state layout:** hand-rendered SVG with `@dagrejs/dagre`, lazy-loaded. Move to ELK only if nested groups become necessary. Confirm the bundle cost when adding it, per `.agents/rules/performance-bundle-size.md`.
- **Mermaid:** stays stored as is. Rendering it is out of scope because of its dependency size and SVG safety work, and `svg.ts` states that exports never generate SVG. Guidance prefers `diagram.flow`, which validates structurally.
- **Diff:** reuse `sdk/src/richdoc/textdiff.ts`.
- **Code highlighting:** reuse `markdown-code-block`. No shiki in V1.
- **Tables:** reuse the existing `table` block, limited to 100 rows and 20 columns, with no virtualization.
- **Palette:** a new categorical palette validated in light, dark and print. Status colours use the existing tokens. Accent can be customer-themed (`app-theming.md`), so don't hardcode blue. Green stays status-only (`.agents/rules/ui-design.md`).

**Decision 9: feedback is one non-gating record, added after the copy step.**

```prisma
model PlanFeedback {
  id, planId, revisionId, blockId,
  kind,          // 'decision' | 'comment'
  payload,       // validated JSON
  authorUserId,  // required: human only, never agent-supplied
  resolvedByRevisionId?,
  createdAt
}
```

- Clicking never changes the plan. A new revision does.
- Agents read it through `projects_read resource plan_feedback` and see it wrapped by `delimitUntrusted`.
- No wake-up loop exists, so "Send to agent" in the first version means: copy as a prompt, or the agent lists feedback when next asked. A push path is a separate later design.
- Rich comment bodies reuse the comment profile (`comment.ts`).
- `decision` keeps its existing record meaning and gains optional `options[]`. It does not relate to the Run-scoped `Decision` model unless a later design links them.

**Decision 10: entity exhibits store references, never copies.**

- Build on `ReferenceEnhancer`, `createReferenceResolver` and `richDocReferenceTargetSchema`. Resolution runs at view time with the viewer's permissions, and shows "unavailable" otherwise.
- `projection` and exports contain only the identifier and label supplied in the reference, so no private record contents leak into exports.
- `pr.status` reads the `code` module (`CodePullRequest` state, review state, check rollup, reviewers). The stored model intentionally excludes review and comment text, so diffs and review comments are out. Follow `docs/implementation/github-pull-request-review-surface.md`, including its phases.

**Decision 11: live data is limited and comes late.**

- Refresh in this app is `router.refresh()` and server components. There is no realtime layer.
- `AGENTS.md` forbids retired Live views returning as a parallel model, and RunTasks are already the progress model.
- Entity exhibits are live by reference, which handles most of the need.
- Aggregate bindings (issues by status) come last: an optional `binding` beside `data`, registered resolvers only, resolved server-side per viewer, no arbitrary queries, and read-only. `data` holds the write-time snapshot as the fallback.

**Decision 12: three tiers, with a fixed escalation order.**

| Tier             | What             | Who writes code | Trust                                                                            |
| ---------------- | ---------------- | --------------- | -------------------------------------------------------------------------------- |
| Blocks and prose | Existing RichDoc | Nobody          | Sanitized HTML                                                                   |
| Exhibits         | Typed data       | 876             | First-party React                                                                |
| Artifacts        | Generated pages  | Agent           | Sandboxed iframe (`allow-scripts`, opaque origin, CSP) with a 1 MiB source limit |

Anatomy belongs in tier 3, built with its own kit and checks, and used only when the user asks or the mechanism truly needs it. It takes real time: its own guide budgets up to an hour for its smallest size, and hours for larger ones. Its principles apply across tiers:

- **Truth first.** Every number shown comes from one model. For exhibits, readouts and captions derive from `data`.
- **Stillness.** Stop motion when offscreen and under reduced motion.
- **Verify like a critic.** Tier 3 agents capture desktop and phone screenshots and read them before finishing.

### 3.2 Exhibit catalog

**Status key:** Upgrade = existing block, needs a better renderer. New = new exhibit.

**Phase 1: existing blocks, upgraded**

| Block                                 | Upgrade                                                                           |
| ------------------------------------- | --------------------------------------------------------------------------------- |
| `architecture`                        | Real graph layout (shares the flow renderer)                                      |
| `timeline`                            | Visual timeline with status. Treat its `at` integer unit as needing confirmation. |
| `implementation-sequence`             | Numbered, connected steps                                                         |
| `comparison`                          | Aligned columns, 2 to 4 options                                                   |
| `decision`                            | Status treatment. Options come in Phase 3.                                        |
| `risk`, `assumption`                  | Consistent severity and status treatment                                          |
| `acceptance-criteria`, `verification` | Scannable checks                                                                  |
| `change-summary`, `before-after`      | Grouped by change kind, side by side                                              |
| `api-sample`, `code`, `table`         | Polish and contained horizontal scroll                                            |

`ui-mockup` is excluded. It holds a viewport and annotations but no layout, so it cannot render a mockup.

**V1: new exhibits (8)**

| ID               | Data                                                                                                     | Limits                                                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `chart.bar`      | `categories[]`, `series[{id, name, values[]}]`, `orientation?`, `stacked?`, `valueFormat?`               | 30 categories, 6 series, lengths must match                                                                          |
| `chart.line`     | `xAxis{label?, type}`, `yAxis{label?, valueFormat?}`, `series[{id, name, points[{x, y}]}]`               | 6 series, 500 points                                                                                                 |
| `chart.pie`      | `segments[{label, value}]`, `valueFormat?`                                                               | Non-negative values. Up to 6 shown; the renderer groups extras into "Other". The original limit of 20 is unreadable. |
| `metric.row`     | `metrics[{label, value, unit?, delta?}]`                                                                 | 6 metrics                                                                                                            |
| `diagram.flow`   | `nodes[{id, label, description?, kind?, status?, group?}]`, `edges[{from, to, label?}]`, `direction?`    | 40 nodes, 80 edges, edges must reference real nodes                                                                  |
| `diagram.states` | `states[{id, label, description?, terminal?}]`, `transitions[{from, to, event, condition?}]`, `initial?` | 30 states. Click through valid transitions.                                                                          |
| `code.file-tree` | `root?`, `entries[{path, kind, change?, note?}]`                                                         | 300 entries, relative paths only                                                                                     |
| `code.diff`      | `file`, `language?`, `before`, `after`                                                                   | 20,000 characters per side. Prefer `code-reference` for existing code.                                               |

Every chart has a "View data" table generated from its data. Every diagram has a list or tree alternative from the same data. No exhibit accepts colours, coordinates, CSS or URLs. Any link must pass `isAllowedRichDocUrl`.

**V2: work-aware and decision support**

| ID                                            | Purpose                                                                                                 |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `work.issues`                                 | Issue list by reference                                                                                 |
| `work.dependencies`                           | Issue and Goal dependency map (shares the flow renderer)                                                |
| `pr.status`                                   | State, checks, reviewers, merge state                                                                   |
| `run.progress`                                | Run, RunTasks and current Execution (reuse `execution-tree`, `run-summary`)                             |
| `decision.tradeoffs`                          | Options scored against criteria                                                                         |
| `model.scenarios`                             | Discrete inputs mapping to precomputed outcomes, with no formulas. Sliders move across authored values. |
| `explainer.steps`                             | Step-through of authored stages                                                                         |
| `diagram.sequence`                            | Actors and ordered messages                                                                             |
| `data.schema`                                 | Models, fields, relationships                                                                           |
| `chart.area`, `chart.scatter`, `chart.funnel` | Add on demonstrated need                                                                                |

**Later, on demonstrated need:** histogram, gauge, sparkline, issue board, roadmap, critical path, service map, integration map, migration preview, responsibility matrix, delegation tree, handoff chain, annotated screen. Live aggregate bindings on charts also belong here.

**Never native:** arbitrary formulas, generated code, Anatomy-class figures, 3D or WebGL. Those are artifacts. Plan Approval is also excluded, by the existing no-gate rule.

### 3.3 Phases

Each phase ends with something a person can see or an agent can do.

**Phase 0: lock the vocabulary and fixture**

- Add Exhibit, Visual Plan and Plan feedback to `sdk/src/vocabulary.ts`, and regenerate the terminology doc.
- Build one realistic fixture plan using existing blocks.
- _Exit:_ vocabulary test passes and the fixture renders.

**Phase 1: make existing plans look designed**

- Build the reader mount (Decision 3) and upgrade the Phase 1 blocks.
- Add page composition, on `document-view.tsx` rather than a new tree: `content` and `wide` widths, section rhythm, heading anchors and a section nav on long plans. `.rd-reader` styles live in `editor.css`.
- Mobile: wide content scrolls inside its own container, never the page body.
- Add the chart palette. Add the flow layout, used first by `architecture`.
- _Exit:_ the fixture looks excellent on desktop and at 390px in light, dark and print. The Markdown projection and export are unchanged. Plans with no upgraded blocks ship no new client code. No schema change.

**Phase 2: exhibit block and first four exhibits**

- Add the `exhibit` block (Decisions 2 and 5) and the catalog (Decision 6).
- Add `chart.bar`, `chart.pie`, `diagram.flow`, `code.file-tree`.
- Add a Tiptap carrier: humans can edit a plan containing exhibits without losing them, with a read-only preview and no insertion from the block menu. `convert.ts` currently throws on unknown types, so this is mandatory.
- Bump `RICHDOC_MARKDOWN_CONVERTER_VERSION`.
- _Exit:_ an API-written plan renders on the web, exports meaningfully in all three formats, survives a human edit, and shows its projection when a renderer is forced to fail.

**Phase 3: agents can write Visual Plans**

- Make the MCP changes (Decision 6), `source` compile (Decision 4), guidance (Decision 7), and `delimitUntrusted` on plan reads.
- Run the authoring evaluation with 10 briefs across at least two harnesses, each with planning rules that conflict with the recipes. Record for `source` and raw JSON: first-write validity, repair rounds, tokens, required sections kept, forbidden content added, and exhibits judged decorative.
- _Exit:_ an agent given "plan X as a visual plan", naming no exhibit types, produces a valid plan. Every required section and prohibition in the test rules is honoured in all 10.

**First release ships here.**

**Phase 4: finish V1**

- Add `chart.line`, `metric.row`, `diagram.states`, `code.diff`.
- Add `decision` options, with local selection and **Copy as prompt** on feedback (from Thariq's copy-as-prompt pattern). No new tables.

**Phase 5: plan feedback**

- Add `PlanFeedback`, the tray, comments anchored to blocks and revisions, `projects_read resource plan_feedback`, and revision diff (`revision-diff.tsx`).
- _Exit:_ feedback stays pinned to its revision, agents cannot write it, and agent reads are delimited.

**Phase 6: work-aware exhibits**

- Add `work.issues`, `pr.status`, `run.progress`, `work.dependencies` (Decision 10).
- _Exit:_ a viewer without access sees "unavailable", and exports contain no resolved private data.

**Phase 7: scenarios and more explanation**

- Add `model.scenarios`, `explainer.steps`, `decision.tradeoffs`, `diagram.sequence`, `data.schema`.

**Phase 8: artifact tier improvements**

- Add guidance for escalating to artifacts, and optional Anatomy recipes.
- Extend the bridge only if there is demand. All four current messages stay: `artifact:ready`, `artifact:resize`, `artifact:export-data`, `host:set-theme`. Any new message gets schema, rate and size checks, and `request-action` stays a request that the host authorizes.

**Phase 9: live aggregate bindings**

- Only if real plans need it after Phase 6 (Decision 11).

### 3.4 Requirements

**Security**

- Exhibits: JSON only, no HTML, no evaluated code, no arbitrary fetching, no privileged writes. All strings are escaped through the existing `html.ts` helpers and rendered as React text.
- Every interactive action goes through the host, which authorizes it.
- Sandbox flags stay as they are.
- `validatePins` scans only top-level blocks. Keep exhibits top-level so no pin can hide inside one.

**Accessibility**

- Keyboard operation, visible focus, no meaning from colour alone, reduced motion.
- Reuse the `toStaticHtml` projection as the accessible alternative, so the two can't drift.
- Use `@axe-core/playwright` (installed; usage is limited today).

**Testing**

- **SDK:** catalog completeness, every example validates, projections are deterministic and safe, upcasters are pure, caps reject oversized JSON.
- **Server:** write rejection with all issues, `dryRun` parity, read-path tolerance, projection overwrite, patch conflicts.
- **Web:** per-renderer valid and failing payloads, keyboard use, themes, 390px.
- **MCP:** policy entries, profile pins still hold, capability size limit, `describe` output, untrusted wrapping.
- **Browser:** the full fixture on desktop and mobile, plus export. `mcp/src` has no tool-snapshot pattern, so don't add one for this.

**Compatibility**

- Existing Markdown and RichDoc plans keep their content.
- Revisions stay immutable.
- Upcasters run on read and never rewrite storage.
- Removing a renderer must leave a readable block.

### 3.5 Non-goals

Agent-written React or CSS in exhibits. New stored plan types or modes. Approval gates. Rendering Mermaid. A visual editor for exhibits. A general website builder. Refactoring existing RichDoc switches into the registry. Making plans visual by default.

### 3.6 Acceptance for first release (end of Phase 3)

- [ ] Plans still support only `markdown | richdoc`, with no version bump.
- [ ] Existing plans keep their content, and upgraded blocks render visibly better.
- [ ] Four exhibits work end to end on web, API, MCP and all three export formats.
- [ ] Agents discover, describe, dry-run and write without naming exhibits up front.
- [ ] All 10 evaluation runs honour the test planning rules.
- [ ] Human editing never loses an exhibit.
- [ ] One failing exhibit never downgrades the rest of the plan.
- [ ] Charts have data tables, diagrams have text alternatives, and interactions work by keyboard.
- [ ] The page is excellent at 390px, in both themes and in print.

---

## Part 4. Not confirmed

- **Thariq's or Anthropic's `html-plan` skill:** not found at the probable repository paths, and the "why, what, how, where" hierarchy could not be confirmed. The Thariq article and gallery are real, and the plan cites those instead.
- **Prior art:** json-render, A2UI and MCP Apps were read mainly through summaries and secondary sources. Thesys C1, CopilotKit, Tambo and Notion or Linear block models were not checked. They inform no decision above.
- **Compact input (Decision 4):** the benefit is reasoning, with no strong published evidence. Phase 3 measures it, and the design allows removing it.
- **Dagre over ELK and the pie-chart cap of 6:** based on general knowledge, not measured here. Confirm dagre's bundle cost when it is added.
- **Exhibit limits in 3.2:** starting values, to be tuned against the fixture.
- **Other RichDoc surfaces:** server RichDoc validation was found in plans and comments. Docs, issue and portal content also have RichDoc columns, and whether exhibits can reach them needs checking in Phase 2. The default is plans only.
