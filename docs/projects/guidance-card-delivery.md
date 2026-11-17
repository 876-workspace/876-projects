# Guidance card delivery

Contextual cards are authored as guidance revisions under `projects/cards/`.
The seed publishes those revisions through the existing canary and stable
release process while retaining console ownership. Delivery claims are stored
separately from resolution exposures, because resolving a revision does not
establish that a tool result carried it. The claim key is the session ID and
card digest; a conflict-safe insert permits one winner under concurrency.

Triggers: the MCP adapter calls `POST /guidance/cards/deliver` after a
successful `projects_write resource issue action create`, `issue_comment`, `projects_session start` as orchestrator or
`projects_session end`. The server picks the card (Where work goes, Delegation, Finish,
Planning), skips Finish when the Execution has a report, and offers Planning
when two or more ungrouped issues were created in the session (tracked durably
in `guidance_session_issues`). Cards are chosen by harness and role through the
normal resolver, filtered by the organization's enabled agent features, then
claimed. The result gains a `guidance` field and one text line.

## Remote model guidance delivery

Model-specific guidance (`model-guide` kind) allows operators to deliver targeted
instructions to agents based on the AI model executing the task. In 876 Projects Cloud,
model guides are authored and previewed in the 876 Console and delivered to workers
via `projects_context` at run and delegation boundaries.

### Model developer vs serving provider

The AI catalog decouples the model developer from the serving gateway or provider:

- **Model developer** represents the creator of the model weights and architecture
  (e.g. `google`, `anthropic`, `openai`).
- **Serving provider / gateway** represents the hosting infrastructure through which
  calls are routed (e.g. OpenRouter, Azure OpenAI, Cloudflare AI Gateway).

Guidance targets model developers, not transport gateways. For example, a model identified
as `openrouter/anthropic/claude-3-7-sonnet` is resolved to developer `anthropic`, receiving
Anthropic-wide instructions rather than failing attribution or misclassifying under the gateway.

### Selection rules and match-any semantics

Model guidance artifacts define applicability across three target dimensions:

- `modelDevelopers`: Catalog organization keys (normalized to lowercase, e.g. `google`, `anthropic`).
- `modelFamilies`: Model family strings, with optional trailing wildcard (e.g. `gemini-*`, `claude-3-5-sonnet`).
- `models`: Exact catalog model keys (e.g. `gemini-2.5-flash`, `claude-3-7-sonnet`).

Targeting operates under **match-any** semantics: if an execution matches ANY specified developer,
family, or model selector, the artifact is considered applicable. Independent dimension filters
(`role`, `harnessKey`, `workIntent`, and project scopes) narrow applicability further.

### Ordering and deduplication

When multiple model guides match an execution, they are sorted broad-to-specific:

1. Developer-level matches (`modelMatch: 'developer'`)
2. Family-level matches (`modelMatch: 'family'`)
3. Model-specific matches (`modelMatch: 'model'`)

Within each level, guides are sorted alphabetically by slug. Deduplication ensures that each
artifact slug appears at most once in delivery order, winning at its most specific matching
level while preserving all matched levels in `matchedBy` for administrative inspection.

### Mandatory inline vs overflow retrieval

Model instructions balance immediate visibility against token budget constraints:

- **Mandatory inline**: Mandatory guides (`enforcement: 'mandatory'`) have their full body Markdown
  inlined under `## Required instructions for your model (<modelId>)` up to the configured character
  budget (`MODEL_GUIDANCE_INLINE_CHARS`, default 6,000 characters per Brief Context).
- **Recommended compact**: Recommended and optional guides are rendered in compact form under
  `## Guidance for your model (<modelId>)` showing only summary, bullet rules, and an explicit
  fetch pointer with separate slug and revision arguments
  (`projects_read resource guidance` with `{"slug":"models/google","revision":3}`).
- **Overflow retrieval**: If a mandatory guide exceeds the remaining inline character budget, it is
  never silently truncated. Instead, the oversized body is omitted, replaced by an explicit required
  retrieval directive using the same revision-pinned arguments, and a
  `MODEL_GUIDANCE_OVERFLOW` warning is recorded in the payload.

### Delivery status notices

`modelGuidanceForExecution` returns a structured status code:

- `delivered`: One or more applicable guides were resolved and emitted.
- `none`: The model was identified by the catalog, but no model guides match it.
- `unresolved`: The model identifier was not found in the AI catalog. Surfaced as a one-line notice:
  `Model guidance unavailable (unresolved); call projects_context with your model if guidance is required.`
- `failed`: Database or tenant resolution failed. Surfaced as a one-line notice:
  `Model guidance unavailable (failed); call projects_context with your model if guidance is required.`
- `disabled`: The `modelGuidance` capability is disabled (e.g. in Community edition). Stays completely
  silent: no guides delivered, no error thrown, and no notice emitted.

### Canary vs stable (Decision D1)

Runtime agent executions (`projects_context`) resolve exclusively from the **stable** publication
channel. The **canary** channel enables safe operator testing and verification via Console Preview
or explicit `projects_context({ channel: 'canary', model })`. Canary revisions never alter
production worker behavior without explicit selection.

### Refresh boundaries (no mid-turn injection)

Model guidance is injected strictly at discrete workflow execution boundaries—principally
when an execution fetches `projects_context` during task initialization or delegation handoff.
There is **no mid-turn prompt injection** or dynamic modification of running context windows.
Updates published mid-turn take effect on the subsequent brief or execution pull.

### Exposures as the record of applied revisions

Whenever `projects_context` is generated for a concrete `executionId` and model instructions
are emitted, idempotent `GuidanceExposure` records are written linking the execution ID,
artifact ID, revision ID, and source (`projects_context`). This guarantees an auditable,
immutable ledger of which prompt revisions each agent actually received.

### Practical authority caveat

Remote model instructions provide workflow rules, operational boundaries, and codebase conventions;
they are **not provider-level system instructions** or tamper-proof safety guardrails. Practical
authority depends on how each host harness formats tool output and incorporates Brief Context
into the agent's context window.
