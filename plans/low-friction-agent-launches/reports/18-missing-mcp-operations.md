# Missing MCP operations

## Summary

All three parts are in the working tree, uncommitted: 36 new MCP operations,
`eight76 executions report <id>`, and `docs.write` reading sources from a named
folder or a commit. No API route was added or changed. Nothing was run against a
live API.

Two things limit who can use the new operations:

- **Delegated tokens cannot use any of them.** A `pjdt_` token is held to an
  allowlist of routes in `delivery.worker-authorization.ts`, and none of these
  routes is on it. The API refuses, and the agent sees the refusal. A delegated
  worker therefore cannot change even its own time entry, although the MCP
  policy allows it.
- **Webhooks need `PROJECTS_INTEGRATION_TOKEN`.** The webhook routes accept only
  an integration client token.

## Changes

### Operations added

Rights: **all** = any role with the read right, **orch** = orchestrator only,
**own** = a worker too, for its own user's entries. Every `delete` needs
`confirm`.

| Operation | What it does | Rights |
| --- | --- | --- |
| `issue.delete` | Delete an Issue by key or ID | orch |
| `time_entry.update` | Change a time entry, in Time or in Projects, wherever it is stored | own |
| `time_entry.delete` | Delete a time entry | own |
| `template.create` | Create a project template | orch |
| `template.update` | Change a project template | orch |
| `template.delete` | Delete a project template | orch |
| `issue_template.list` | List Issue templates | all |
| `issue_template.get` | Read one Issue template | all |
| `issue_template.create` | Create an Issue template | orch |
| `issue_template.update` | Change an Issue template | orch |
| `issue_template.delete` | Delete an Issue template | orch |
| `automation_rule.list` | List rules | all |
| `automation_rule.get` | Read one rule | all |
| `automation_rule.create` | Create a rule | orch |
| `automation_rule.update` | Change a rule | orch |
| `automation_rule.enable` | Turn a rule on | orch |
| `automation_rule.disable` | Turn a rule off | orch |
| `automation_rule.delete` | Delete a rule | orch |
| `webhook_endpoint.list` | List endpoints | orch |
| `webhook_endpoint.get` | Read one endpoint | orch |
| `webhook_endpoint.create` | Add an endpoint | orch |
| `webhook_endpoint.update` | Change an endpoint | orch |
| `webhook_endpoint.delete` | Delete an endpoint | orch |
| `webhook_delivery.list` | List deliveries | orch |
| `project_budget.get` | List a project's budgets, or read one | orch |
| `project_budget.set` | Add a budget, or change one by ID | orch |
| `project_rate.get` | List a project's rates, or read one | orch |
| `project_rate.set` | Add a rate, or change one by ID | orch |
| `team.list` | List Teams | all |
| `team.get` | Read one Team | all |
| `team.create` | Create a Team | orch |
| `team.update` | Change a Team | orch |
| `team.retire` | Retire a Team | orch |
| `team_member.list` | List members | all |
| `team_member.add` | Add a member | orch |
| `team_member.remove` | Remove a member | orch |

Each has a resource summary, described inputs and one example. New inputs use
`project`, `team`, `goal`, `issue` and `user`, without an `Id` suffix.

### Command line

`eight76 executions report <id> [--json]` prints the newest report: title,
result, body, the checks recorded for that execution and the changed files the
session recorded. `--json` prints `{report, checks, changedPaths}`. With no
report it says so and exits with 1.

### Sources of a documentation page

`docs.write` takes `directory` (absolute) and `commit`. Sources are read from
the root of the repository that holds the folder. With `commit` they are read
with `git show`. Links and paths that leave the repository are refused, and a
missing file is named with the folder or commit searched.

### Defect fixed on the way

`automationRules.remove` and `projectTemplates.delete` in the SDK parsed the
API's delete answer as a full record, so a successful delete reported
`invalid-response`. Both now parse the delete answer. This also affects the
screens that call them.

## Changed files

- New, `mcp/src/`: `automation-rule-tools.ts`, `docs-sources.ts`,
  `finance-tools.ts`, `issue-delete-tool.ts`, `record-annotations.ts`,
  `team-actor.ts`, `team-tools.ts`, `template-tools.ts`, `time-entry-tools.ts`,
  `webhook-tools.ts`, `record-operations.test.ts`, `docs-sources.test.ts`
- Changed, `mcp/`: `README.md`, `src/config.ts`, `src/docs-tool-text.ts`,
  `src/docs-unit-tools.ts`, `src/feature-policy.ts`,
  `src/gateway/summaries.ts`, `src/operations/catalog.ts`,
  `src/operations/registry.test.ts`, `src/time-client.ts`,
  `src/tool-definitions.ts`, `src/tool-policy.ts`
- Changed, `cli/`: `README.md`, `src/executions-command.ts` and its test
- Changed, `sdk/src/resources/`: `automation-rules.ts`,
  `project-templates.ts` and their tests
- New: `.changeset/record-operations-for-agents.md`

## Verification

| Check | Result | Observed |
| --- | --- | --- |
| `tsc --noEmit` in `mcp`, `cli`, `sdk` | pass | yes |
| `vitest run` in `mcp` (whole suite) | 1309 passed, 11 failed | yes |
| `vitest run` on the 8 files with failures, `--testTimeout=30000 --maxWorkers=3` | 136 passed | yes |
| `vitest run` on the 2 changed SDK test files | 22 passed | yes |
| `vitest run src/executions-command.test.ts` in `cli` | 4 passed | yes |
| `eslint` on changed files | 0 errors, 5 unused-variable warnings from omit-by-destructuring | yes |
| `docs.check` workflow | timed out twice after 50 s | no result |

The 11 first-run failures were 5-second timeouts (load average 37 on 16 cores)
and a leak check that found a daemon started from another worktree
(`/root/wt/agent-tools-main`).

`prettier --check` still flags `cli/src/executions-command.ts` and its test,
`mcp/src/tool-definitions.ts` and `sdk/src/resources/project-templates.ts`.
All four were flagged before this change, so they were not reformatted.

The snapshot that changed is the operation list in
`operations/registry.test.ts`. The six gateway tools and their fixture are
unchanged.

## Deviations

- Left out, no API route: **testing a webhook endpoint**. The only related route
  replays one past delivery.
- `issue_template.list` and `issue_template.get` were added. Without them an
  agent has no ID to update or delete.
- Budget, rate and webhook reads are orchestrator only, narrower than the other
  reads, because they show cost rates and integration settings.
- New setting `PROJECTS_INTEGRATION_TOKEN` for the webhook operations.
- Schemas are in each tool file, as in `goal-tools.ts`, not in `schemas.ts`.
- `operations/catalog.ts` was edited by hand. Its generator reads a private
  inventory that is not in this repository, so the inventory needs the same 36
  rows before the next regeneration.

## Known limitations

- **Webhook secrets:** the API never returns one, not even at creation, so no
  operation shows one. A caller must supply the secret its receiver verifies
  with. Without one the API makes a secret nobody can read. A `dryRun` of a
  create or update echoes the caller's own input, secret included.
- **Webhook screens:** `src/lib/clients/integration.ts` builds the integration
  client without a token, so the settings screens should get
  `projects/not-configured`. This is from reading the code, not from running
  it. Not changed here.
- **Teams and Issue templates** act as the configured user, so they need
  `PROJECTS_DEFAULT_USER_ID` or a saved login with a user.
- **Time entries:** a worker can change its own but cannot list or create them,
  because `time_entry.list` and `create` have no policy entry and stay
  orchestrator only. That was not changed.
- Not covered: project billing settings, deleting budgets or rates, and
  restoring a retired Team.
- `docs.check` reads the server's folder as before; only `docs.write` changed.
- No documentation pages were written or checked, because `docs.check` timed
  out.
