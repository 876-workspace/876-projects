# Sub-agent sessions and account names

## Summary

Partial implementation. The hook template, sub-agent activity panel and title handling are changed. The Codex shared identity regression remains: the existing fixture's only shared identifier is inside `auth.json` token fields, which this Brief forbids reading.

## Changes

- Added the missing Claude session matcher to the hook template.
- Empty sub-agent plan panels show the session's activity, current tool or note when available. Both session detail surfaces pass the activity.
- Claude sub-agents use their agent type as the fallback title, never the launch description. A pre-created worker uses the Brief title returned in its assignment; the API mapper also resolves a later-linked Brief over the fallback title.
- Codex identity was not changed. The pre-Phase 3 reader extracted `tokens.account_id`; the current code correctly returns a low-confidence machine-local reference when no non-secret identity is available.

## Changed files

- `mcp/templates/hooks/claude-code/settings.example.json`
- `cli/src/integration/hook-client.ts`, `hook-run.ts`, `integration.test.ts`
- `src/features/agents/agents-page.tsx`, `fleet/agent-trail.tsx`, `fleet/agent-trail-crew.test.tsx`, `src/features/delivery/components/runs-workspace.tsx`
- `apps/api/src/modules/agent-sessions/agent-session.mapper.ts` and `agent-session.mapper.test.ts`
- This report.

## Verification

| Check | Result |
| --- | --- |
| `cd cli && npx vitest run src/integration src/daemon/account-profile.test.ts src/daemon/accounts.test.ts --maxWorkers=1` | Failed: 198 passed, 3 failed. The known shared Codex identity case expects an identifier from token fields; the doctor test sees extra host checks; the Codex lifecycle test sees an inherited PID. The template synchronization test passed. |
| `cd apps/api && npx vitest run src/modules/delivery/delivery.usage.test.ts src/modules/agent-sessions/agent-session.mapper.test.ts --maxWorkers=1` | Passed: 60 tests. |
| `cd apps/api && npx vitest run src/modules/delivery/delivery.usage.test.ts --maxWorkers=1` | Passed: 32 tests. |
| `cd apps/api && npx vitest run src/modules/agent-sessions/agent-session.mapper.test.ts --maxWorkers=1` | Passed: 28 tests after the final title change. |
| `pnpm exec vitest run src/features/agents/fleet/agent-trail-crew.test.tsx --maxWorkers=1` | Passed: 6 tests. |
| `git diff --check` | Passed. |
| Typechecks | Not run, as directed: insufficient machine memory. |
| `projects_workflow docs.check` | Completed; nine requirements remain open (three package overviews, one integration and five informational). Gate is off. |

## Questions and recommendations

- **Consent:** Should disabling `fleet.showAccountNames` immediately revoke stored names and should all metadata reads obey the shared machine consent setting? Recommend yes to both, with an explicit sync/revocation on preference change and tests proving no reads when disabled. D05 requires opt-in and masked names, but does not specify the revocation mechanism.
- **Ownership:** How is a synced account bound to an authorized owner? Recommend deriving ownership from authenticated enrollment or an explicit owner claim, retaining the API rejection for unowned names until then; do not infer ownership from a display name.
- **Account identity:** How should existing cross-machine Codex accounts retain their reference without accessing token fields? Recommend a persisted non-secret reference or explicit existing account link, with a migration for previously established references. Do not silently claim high confidence for machine-local fallbacks. The test fixture must be revised only after the non-secret source or migration is agreed.

Codex and agy plan extraction and end-to-end privacy and ownership coverage noted in report 03 remain open. No new provider behavior was invented.

## 876 limitations

The delegated credential could not read Project or Run details via `projects_context`; the assignment and session were returned. No native todo tool was available in this harness, so the session task list was updated directly.
