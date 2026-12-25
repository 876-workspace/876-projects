# Handoff state, phase Issues and outside agent identity

## Summary

All three parts of the Brief (PROJ-1386, PROJ-1387, PROJ-1388) are built and uncommitted. A handoff item now follows its Issues, merged pull requests and 876 workers. A plan import links each phase to its own Issues. The four outside agents have their own names and marks.

Read the first two items under Known limitations before releasing: the hourly repair job may not run on Vercel, and older installed clients will reject the new handoff fields.

## Cause

- A handoff item changed only when the agent called the reporting API.
- `placeBrief` stored the phase's first Issue, else the Run's. The plan import linked no phase to an Issue.
- `extractPlanPhaseNames` took the second table column as the phase name.
- `externalWorkerHarnessSchema` had two agents, and `claude-duet` used the Claude Code icon.

## Fix

### Handoff state

- New `work-handoffs.settlement.ts` locks a handoff, judges each open item, ends the sessions and claims of items that moved, and closes the handoff when nothing is open.
- It is called after an Issue closes (single, bulk, delivery advance, Run completion, finalization retry), after a signed merge, when a session joins a Brief, and by `closeExpiredHandoffs` before expiry.
- `issueKey` and the new `issueKeys` come from the phase's current Issues. Starting an item now claims that current Issue too.
- The new item field `awaitingReview` drives "ready for review".

### Phase Issues

- The phase table is read by its headings. Issue ranges are expanded (100 Issues at most per range).
- A repeat import adds missing links and removes none. It replaces a stored phase title that is not a name, and the Run step title mirrored from it.

### Identity

- Added `grok-bot` and `cloud-agent`. `claude-duet` without `--model` records `claude-opus-5-6`.
- `cloud-agent` without a model is stored as an empty string and returned as `null`. No migration.
- New `harnesses/claude-duet` mark, drawn from the reference. Screenshots at 14 px and 20 px, light and dark: `01-marks-1x.png`, `01-marks-3x.png`.
- Added a `grok-bot` entry to the AI catalogue seed. `cloud-agent` has none.

## Decisions taken in this Brief

| Question | Choice |
| --- | --- |
| A phase with both done and canceled Issues | Finished; all canceled means released |
| Which linked pull requests count for a Brief | Only through sessions that joined the Brief after the handoff, so an earlier attempt's merge does not finish a rework |
| Who is not "another 876 worker" | The handoff's own sessions, its creator, orchestrator sessions, the same outside agent, and outside work records |
| Order when two rules apply | Merged pull request, then Issues done, then released |
| Key on a handoff the server closes | Revoked. An agent's own last finish keeps the existing one-day correction window |
| Late finish on a finished item the agent never started | Still refused with `projects/work-handoff-item-unavailable` |
| "Ready for review" without a pull request | Dropped once every Issue of the item is done |
| A handoff without `model` for an agent that needs one | Refused with `projects/invalid-request`, `param: model`, except `claude-duet` and `cloud-agent` |

## Wording to replace

The Brief gave no text for these. Each has a `TODO(guidance)` marker.

- Session summaries "The work was delivered" and "The work was given back" (placeholders written here).
- The import problem line `Issue <key>: <existing error message>`.
- The `execution.record_external` MCP description, unchanged, still names two agents.
- The `model` field description of `createWorkHandoffSchema`, unchanged.

## Changed files

- API, `apps/api/src/modules/`: `work-handoffs/` (new `work-handoffs.settlement.ts`, plus `index`, `repository`, `serializers`, `service`, `expiry`, `agent-repository`, `agent-serializers`, `agent-service`), `delivery/delivery.plan-import.ts`, `delivery/delivery.status-cascade.ts`, `delivery/delivery.finalization-service.ts`, `development-links/development-links.github.ts`, `issues/issues.service.ts`, `plans/plan-phases.repository.ts`, `plans/plan-phases.service.ts`.
- SDK, `sdk/src/`: `work-handoffs.ts`, `external-execution.ts`, `planning-folder.ts`, `shared/ai-branding/identity.ts`, `shared/ai-branding/manifest.ts` (generated), `ai-catalog/seed/harnesses/first-party.ts`.
- CLI and MCP: `cli/src/handoff-command.ts`, `mcp/src/tool-definitions.ts` (comment only).
- Web, `src/`: `features/agents/handoffs/` (`handoff-items`, `handoff-status`, `handoff-fixture`), `features/agents/presence/` (`harness-mark`, `identity`), `ai/branding/` (`claude-duet.svg`, `sources.json`, `ai-brand-icon`), `components/ui/icons.ts`, `app/(app)/issues/[issueRef]/_components/issue-handoff-data.tsx`.
- Tests: new `work-handoffs.settlement.integration.test.ts`; cases added or updated in the neighbouring test files.

Files the other two workers may also be changing: `delivery.status-cascade.ts`, `delivery.finalization-service.ts`, `issues.service.ts`, `presence/harness-mark.tsx`, `presence/identity.ts`. The edits there are small call sites.

## Verification

| Check | Result |
| --- | --- |
| Type check `sdk`, `cli`, `mcp`, web, `apps/api` (`tsc --noEmit`) | Observed: all 5 exit 0 |
| `apps/api` unit tests: handoffs, delivery, issues, development links, plans, code, worker | Observed: 192 files, 2,421 passed, 382 database tests skipped |
| `apps/api` unit tests: AI catalogue, automation | Observed: 221 passed, 16 skipped |
| Database tests: handoffs, agent sessions, 4 delivery suites (port 55438) | Observed: 236 passed, 4 failed. The same 4 (`one-brief` 3, `managed-delegations` 1) fail on an untouched copy of the base |
| `sdk` full suite | Observed: 2,100 passed |
| `mcp` full suite | Observed: 1,124 passed |
| `cli` full suite, without session environment variables | Observed: 2,778 passed, 12 failed, 1 skipped, in 6 daemon and hook files |
| Those 6 `cli` files, base against change | Observed: base 13 failed, change 8 failed, differing between runs. The 2 names seen only with the change passed alone. Load average was 30 to 75 |
| Web tests: agents, branding, fleet, external work, Issue handoff | Observed: 45 files, 413 passed |
| Settlement tests with settlement switched off | Observed: 11 of 13 failed. The other 2 (unchanged item, later-linked Issue) did not |
| Phase table tests on the old parser | Observed: failed |
| Import, identity and web cases failing first | Not run |
| Temporary database import of this plan, then a repeat after a hand-added link | Observed: links kept, missing link and title restored |
| Parse of the real `crm-conversation-editor` plan | Observed: 6 phases linked, no names |
| ESLint on changed files | Observed: 0 errors, 2 warnings on lines not changed here |
| Prettier | Observed: applied to files that were formatted at the base. 7 files already unformatted there were left alone |
| Mark screenshots at 14 px and 20 px, light and dark | Observed. Rendered from the SVG files, not in the running app |
| Signed-in pages in the running app | Not run |
| `docs.check` | Observed for one path. Calls with 7 or more paths timed out after 50 s, so the full path list was not checked |

## Documentation

Drafted the module page "Work handoffs" (`module:apps/api/work-handoffs`, not published). Two requirements from the one-path `docs.check` stay open: the informational module requirement on its suggested key, and a contract requirement for an overview page of `apps/api`. That overview spans more than this Brief.

## Known limitations

- **The repair job may not run.** `closeExpiredHandoffs` is scheduled only by the Cloudflare worker (`apps/api/wrangler.jsonc`). `vercel.ts` lists no cron for it. Which one serves production was not checked.
- **Older clients.** The SDK validates responses against a strict schema, so an installed `eight76` or MCP server from before this change will reject handoff responses with `issueKeys`, `awaitingReview`, the new agents or a `null` model. Read from the code; not tested.
- Existing open handoffs name the Run's Issue until their plans are imported again. Until then an item finishes from the Run's Issue or its own pull request.
- Run finalization can still release a working item before its Issue closes, as before.
- `execution.record_external` still requires `model` for every agent.
- The Grok Bot catalogue entry and the new Duet icon reach a database only when the AI catalogue seed is applied.

## Follow-up actions

1. Confirm which scheduler runs in production, and add the handoff job there if needed.
2. Release `sdk`, `cli` and `mcp` with the API.
3. Re-import the plans of the open handoffs, and apply the AI catalogue seed.
4. Write the `TODO(guidance)` texts.

## 876 problem

`execution.report` was refused for this session: "The delegation credential is no longer valid." This file is the only copy of the final report, and the orchestrator needs to attach it to Execution `agex_01a2adbe701771b49722494b6ba1e640`.
