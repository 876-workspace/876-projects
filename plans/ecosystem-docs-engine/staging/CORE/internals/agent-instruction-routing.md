---
title: Agent instruction routing and verification
summary: Cross-harness AGENTS.md charter, seven domain rule indexes, skill wrappers, line budgets, automated checks, and Claude load telemetry.
layer: internals
kind: architecture
sources:
  - AGENTS.md
  - CLAUDE.md
  - GEMINI.md
  - scripts/check-instructions.mjs
  - scripts/check-instructions.test.mjs
  - .claude/settings.json
  - package.json
replaces:
  - /root/projects/876/docs/agent-instructions/README.md
---

# Agent instruction routing and verification

Repository agent instructions follow a single canonical cross-harness charter (`AGENTS.md`) paired with lazily loaded domain rules under `.agents/rules/` and action procedures under `.agents/skills/`. This eliminates eager multi-hundred-kilobyte rule mirrors at session startup while keeping Claude, Codex, and Gemini aligned on the same rules.

## Ownership and structure

- **Root charter (`AGENTS.md`):** Canonical cross-harness entry point routing observable tasks to seven domain indexes (`api`, `code`, `finance`, `frontend`, `identity`, `performance`, `storage`) and workflow skills (`git-workflow`, `deployment`, `delegation`, `feature-planning`).
- **Harness shims:** Root and package `CLAUDE.md` files only import their sibling `AGENTS.md`. Root `GEMINI.md` points to `AGENTS.md`. Never recreate `.claude/rules/` or eagerly import detailed rules with `@` syntax.
- **Rules (`.agents/rules/`):** Flat reference files grouped behind the seven domain indexes. Each rule carries read/skip headers so an agent can discard an accidental load quickly. Companion links are conditional, not eager preload directives.
- **Skills (`.agents/skills/`):** Action procedures live here; Claude skill files are minimal wrappers referencing the canonical skill so symlink support is unnecessary across harnesses.
- **Package-local instructions:** Package-specific commands and facts stay in package `README.md` / `AGENTS.md` files. Next.js-generated instruction blocks remain within the same size budget.

## Size budgets and maintenance rules

| File category | Line ceiling | Ownership constraint |
| --- | ---: | --- |
| Root `AGENTS.md` | 200 lines | Canonical charter + task router; no inline detailed rule bodies. |
| Domain index (`.agents/rules/<domain>/index.md`) | 100 lines | Concrete task triggers only; never register frozen product roadmaps. |
| Package-local `AGENTS.md` | 100 lines | Package facts only (including any generated Next.js block). |
| Root and local `CLAUDE.md` shims; root `GEMINI.md` | 25 lines | Import/point only to sibling `AGENTS.md`. |
| Claude skill wrapper | 20 lines | Points to canonical `.agents/skills/<name>/SKILL.md`. |

## Automated verification (`scripts/check-instructions.mjs`)

Run these workspace scripts after any routing, rule, or skill edit (CI runs the check and test commands in the App structure workflow):

- `pnpm check:instructions` — recursively discovers repository and package `AGENTS.md`/`CLAUDE.md` files (skipping dependencies, generated caches, worktrees, and symlinks), validates local Markdown links, `.agents/rules` and `.agents/skills` references, charter imports, missing targets, unreachable rules, normalized duplicates, line budgets, and forbidden eager imports. (Fenced code examples are ignored.)
- `pnpm test:instructions` — executes `node --test scripts/check-instructions.test.mjs`.
- `pnpm inspect:instructions` — prints current root and index file sizes (`--report`).

## Observing Claude instruction loads

`.claude/settings.json` configures an opt-in `InstructionsLoaded` hook calling `scripts/log-instruction-load.mjs`. Starting Claude with `INSTRUCTION_LOAD_LOG=1` appends metadata-only records (timestamp, session ID, file path, load reason, scope — never instruction bodies or transcripts) to the git-ignored `.claude/instruction-logs/loads.jsonl`. The hook is silent by default and never blocks execution. Native `AGENTS.md` loading and ordinary tool reads of `.agents/rules/*.md` are inspected via harness context tools rather than this hook.

## Enforcement boundaries

Instructions communicate conventions; they are not security enforcement. CI enforces routing integrity, imports, and RSC/service boundaries; application authorization and financial tests enforce domain invariants; GitHub permissions and required checks protect protected branches.

## Used by

{% used-by targets=["architecture:CORE/active-package-boundaries"] %}
- Every AI harness (Claude, Codex, Gemini/Antigravity) operating in the `876` monorepo.
- CI App structure workflow (`pnpm check:instructions`, `pnpm test:instructions`).
{% /used-by %}

## Implementation and decisions

{% source path="AGENTS.md" role="owner" /%}
{% source path="scripts/check-instructions.mjs" role="enforcer" /%}
{% source path="scripts/check-instructions.test.mjs" role="test" /%}
{% source path=".claude/settings.json" role="owner" /%}
{% decision id="D01" plan="ecosystem-docs-engine" summary="One ecosystem policy charter across repositories" status="accepted" /%}
