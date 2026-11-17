# Docs: research and write the gateway documentation (Stripe style)

Read `00-shared-rules.md` first. Worker: Grok (`grok-4.7`). Write only under `plans/mcp-tool-surface/docs/`. Don't edit source, tests, other plan files or `docs/`. Commit nothing.

## Research first
1. The house standard: `plans/stripe-style-documentation/plan.md` and `plans/stripe-style-documentation/research/` (A-stripe-anatomy, B-peers-and-tooling, C-standard-for-any-model, D-orchestrator-findings, code-map). Follow C exactly.
2. What was built: `plans/mcp-tool-surface/plan.md`, `decisions/`, `guidance/agent-text.md`, `guidance/tools.json`, `inventory.csv`, `reports/`, and the code in `mcp/src/gateway/`, `mcp/src/operations/`.
3. The web, briefly: how Stripe, and two MCP or API products of your choice, document a small generic tool surface over many operations (resources, actions, describe/introspection, batching, idempotency, errors). Cite each URL you use in `docs/sources.md`.

## Write (in `plans/mcp-tool-surface/docs/`)
- `README.md`: index and reading order.
- `overview.md`: what the six tools are, why (with the before/after numbers from the plan), how authority works.
- `quickstart.md`: the first five calls an agent makes, with real request and response examples taken from tests or the code.
- `reference/` one page per tool: purpose, arguments (from `tools.json`), result shape, errors, examples.
- `operations.md`: how resources and actions work, how to find an input schema, batching, `dryRun`, `confirm`, `idempotencyKey`, projection (`fields`, `view`).
- `workflows.md`: the 27 workflows, one line each, plus three worked examples.
- `migration.md`: legacy tool name → operation, generated from `inventory.csv` (all 229 rows), and the operator commands that moved to `eight76`.
- `errors.md`: every agent-facing error and refusal text in `agent-text.md` §5 and the gateway code, with what to do.
- `sources.md`.

Every example must match the code or tests; mark anything you couldn't confirm with `TODO(verify)`. Plain English, short sentences.

## Report
Write `plans/mcp-tool-surface/reports/08-docs-research-report.md`: files written, sources, what you couldn't verify.
