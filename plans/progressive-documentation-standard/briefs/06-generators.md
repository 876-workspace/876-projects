# Phase 6: Generators (index)

SDK and data-model reference pages are generated from files the repository already has or can print, so agents write only what code cannot say.

## Decisions that apply

- **D09**: "Reference pages are generated first and written second." Each generator is three parts: a client collector in the MCP that parses the file, a branch of the snapshot schema, and the server's page writer. "A generated field is owned by the generator: a refresh overwrites it. A written field… is owned by the agent and survives a refresh."
- **D24**: the `typedoc` generator records the package's version on its Package entity.
- **D23**: generators exist for TypeScript and OpenAPI first; other languages write `symbol` pages by hand.

## Child briefs

| Brief | What | Worker |
| ----- | ---- | ------ |
| `06a-typedoc-generator.md` | Collector key `typedoc`: `sdk-resource` and `sdk-method` pages from TypeDoc JSON | Gemini Flash High |
| `06b-schema-generator.md` | Collector key `schema`: `data-model` pages from a schema export | Gemini Flash High |

Order: 06a, then 06b. Both edit `sdk/src/types/docs-collectors.ts`, `mcp/src/docs-collectors.ts` and `apps/api/src/modules/docs/docs.collectors.ts`.

## Done when

TypeDoc JSON of this repository's own SDK produces `sdk-resource` and `sdk-method` pages with signatures filled; a schema export produces `data-model` pages; a second run of either changes nothing; a `purpose` written by an agent survives a refresh.
