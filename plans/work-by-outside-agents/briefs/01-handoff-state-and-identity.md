# Handoff state, phase Issues and agent identity

Issues: PROJ-1386, PROJ-1387, PROJ-1388 · Report: `plans/work-by-outside-agents/reports/01-handoff-state-and-identity.md`

## Objective

A handoff shows what has really happened to its work, each phase names its own Issue, and each outside agent has its own name and mark.

## Current code

- `apps/api/src/modules/work-handoffs/`: `placeBrief` (service), `serializeWorkHandoff`, `handoffInclude` and `OPEN_ITEM_STATUSES` (repository), `closeLockedHandoff`, and the item transitions in the agent service. `closeReason` is `finished`, `closed` or `expired`.
- `sdk/src/planning-folder.ts`, `extractPlanPhaseNames`. `delivery.plan-import.ts`, about line 1407, uses `phaseNames` for the title. `plan_phase` rows link Issues through their own table.
- `apps/api/src/modules/development-links/development-links.github.ts`, `reconcileSignedMerge`: runs for each merged pull request.
- `sdk/src/external-execution.ts`: the schema and labels of outside agents. `sdk/src/shared/ai-branding/identity.ts`, `CLOUD_AGENTS`, and `sdk/src/ai-catalog/seed/harnesses/first-party.ts` give `claude-duet` the Claude Code icon. `src/features/agents/presence/identity.ts` maps names to keys.
- `cli/src/handoff-command.ts`: `--agent` and the required `--model`.

## Requirements: handoff state (PROJ-1386)

| What happened | Item |
| --- | --- |
| Every Issue of its phase is done | Finished |
| Its phase has no Issue of its own, and the Run's Issue is done | Finished |
| A merged pull request is linked to its Brief, or is the item's `pullRequestUrl` | Finished, with that pull request |
| An 876 worker that is not the handoff's own session starts on its Brief | Released |
| Its Issue is canceled | Released |
| None of these | As the agent last reported |

- [ ] The change happens when the Issue, the pull request or the worker changes, through the code that already handles each event. It also runs in the scheduled job that closes expired handoffs, which repairs handoffs that missed an event.
- [ ] When no item is open and at least one is finished, the handoff closes as `finished`: the key stops, sessions and claims end as in `closeLockedHandoff`, and no Issue changes. When every item was released it closes as `closed`.
- [ ] `issueKey` is read from the phase's current Issues, not from the copy made at creation. Add `issueKeys` with all of them; the page links each one.
- [ ] A handoff that closed because its work shipped reads "Finished 3 h ago". "Ready for review" stays only when the agent itself reported the finish and the pull request is not merged.

## Requirements: phase Issues in a plan import (PROJ-1387)

- [ ] Find the columns by their headings: phase, name or title, Issue or Issues, Brief. Without a usable heading row, keep today's order.
- [ ] A name is never made only of Issue keys, `none`, `—`, `-`, `n/a`, or a path under `briefs/`. With no name, use the Brief's title.
- [ ] Every Issue key in the Issue cell links the phase to that Issue, including a range such as `INV-651 to INV-654`. An unknown key, or one of another Project, is a problem line in the answer, not a failure.
- [ ] Importing again adds missing links, removes none that a person added, and replaces a stored title that breaks the name rule.
- [ ] The dry run reports the same.

## Requirements: identity (PROJ-1388)

- [ ] Outside agents are `claude-duet` (Claude Duet), `codex-cloud` (Codex cloud), `grok-bot` (Grok Bot) and `cloud-agent` (Cloud agent), in the API, the SDK, the command line and the MCP server.
- [ ] `--model` is optional for an agent with a known model: `claude-duet` uses `claude-opus-5-6`. The default lives once, in the SDK, and must exist in the AI catalogue seed. The others need `--model`; `cloud-agent` may leave it out and then shows no model.
- [ ] Claude Duet has its own mark, `harnesses/claude-duet`. The reference is `/root/wt/.chk/duet-icon.jpg`, from its App Store page: a black looped line across a clay (#D97757) rounded shape. Draw it as a clean SVG with a transparent background and no frame. The line must stay readable at 14 px and on a dark page. Follow `src/ai/branding/README.md`: `sources.json` with the App Store URL as the source, the generated manifest, and the sanitizer.
- [ ] Grok Bot uses the existing Grok mark. Cloud agent uses a plain cloud icon from the icon set, not a brand mark.

## Tests

See each fail first. One case for each table row; a handoff whose items finish by different routes; a late agent report on a finished item; an import of each table shape in `plans/crm-conversation-editor` (`Phase | Issue | Brief | Who`) and in this plan; an import repeated after a person added a link; the names and marks of the four agents.

## Constraints

- Follow `AGENTS.md`. Change nothing else. Phase 2 of this plan adds the pull requests nobody handed out: don't start on it.
- Another worker is changing session ownership and the live cards (`plans/live-view-run-ownership`), and one is changing when Runs close (`plans/runs-left-open`). Leave their files alone where you can, and name any you had to touch.
- Prefer no migration. If one is needed, it only adds.
- Port 5432 on this machine is a live database. Never connect to it. A throwaway PostgreSQL runs on 127.0.0.1:55438.
- Don't commit, push, switch branches or start other agents.

## Verification

- The test files you changed and those beside them, run in parallel where they don't depend on each other
- Type checks of `sdk`, `apps/api` (`NODE_OPTIONS=--max-old-space-size=12288`), `cli`, `mcp` and the web app
- ESLint on the changed files
- A screenshot of each mark at 14 px and 20 px, light and dark

## Deliverables

The uncommitted change and the report: cause, fix, changed files, and a row per check with the result you saw.
