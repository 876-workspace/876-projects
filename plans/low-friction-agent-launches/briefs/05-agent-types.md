# Agent types

## Objective

One definition per agent type decides its instructions, rights, checks and place in the live view, on every surface that launches agents.

## Scope

- New: `sdk/src/agent-types.ts`
- `sdk/src/delegations.ts`, `delivery-enums.ts`, `agent-authority.ts`, `sdk/src/preferences/catalog.ts`
- `cli/src/cli.ts`, `cli/src/daemon/run-command.ts`, `launch-recipe.ts`, `delegations.ts`, `preflight.ts`, `worktree.ts`, `launch/`
- `mcp/src/delegate-tools.ts`, `mcp/src/agent-session-tools.ts`, `mcp/src/gateway/context.ts`
- `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts`, `delivery.schemas.ts`
- `src/app/(app)/settings/agents/`, `src/features/preferences/`, `src/features/agents/presence/`
- The tests beside these files

Read `../plan.md` and Decisions 1, 2 and 3 in `../decisions/` first. Phase 1 must be in your branch.

## Requirements

### 1. The definitions

| Type | Shown as | Commit and push | Edits files | Needs packages | Parent | Authority |
| --- | --- | --- | --- | --- | --- | --- |
| `orchestrator` | Orchestrator | Yes | Yes | No | None | Orchestrator |
| `implementer` | Implementer | No | Yes | Yes | Caller | Worker |
| `reviewer` | Reviewer | No | No | No | Caller | Worker |
| `verifier` | Verifier | No | No | Yes | Caller | Worker |
| `researcher` | Researcher | No | No | No | Caller | Worker |
| `planner` | Planner | No | Only `plans/` | No | Caller | Worker |
| `documenter` | Writer | No | Docs and records only | No | Caller | Worker |

Each definition has these fields and a short instruction text. `executionFunctionRoleToAuthority` reads the authority from here. Today's worker instructions are the implementer's text. Reviewers and researchers are told not to change files. All types share the lines about `projects_context`, the todo list and the report, which exist once.

### 2. Launching with a type

- `eight76 run`, `eight76 delegate`, the recipe command and the `delegate.start` workflow take `type`. It replaces `role` in their inputs. Update every caller, guidance text and test in this repository. The stored column and the API field stay `role`.
- `writer` means `documenter`. An unknown type is refused with the list of types.
- Without a type, a Brief's kind decides, as `roleForBriefKind` does now. A free-text launch is an implementer.
- The parent rule, instructions, workspace check and package step read the definition. Remove the `role === 'orchestrator'` checks it replaces. Keep the permission checks in the API and MCP server.
- A type that does not edit files starts with the tool's read-only mode when its launch profile has one. Otherwise the instructions are the only guard, and the launch says so in one line.

- An orchestrator launched by a person, or by a session with orchestrator rights, gets a token with orchestrator scope. Today it gets a worker's token: creating a Goal, an Issue or a comment on another Issue of the delivery is refused. `delivery.delegation-service.ts` and `resolveLaunchCapabilities` already know both scopes; find where the role is lost. Its rights cover the project of its Goal or Plan. A session with a worker's token still cannot launch one.
- The Writer may publish documentation. `docs.write` needs `documentation.manage`, which workers do not have. Give that one right to the Writer type, for the project of its Issue only. The launcher must hold it too, as for every right.
- The launch output lists the rights that go beyond a plain worker's.

### 3. Changing types

- A new preference `delegation.agentTypes`, for organization and project, holds changes per type: extra instructions of up to 2,000 characters, default model route, and whether packages are needed. It also holds custom types: a key, a name, a base type and the same fields.
- A custom type may narrow its base (no commit, no edits). A value that would widen it is refused by the schema.
- The API resolves the type when it creates the delegation, and stores its key and name on the execution, so that later changes do not rewrite history. Use an existing JSON field of the execution if one fits.
- Settings > Agents & planning gets a section "Agent types": a list with name, what it may do, and an edit form in the existing sheet or dialog. People without `settings.edit` see it without the controls. The API enforces that permission.

### 4. Installing packages

A preference `delegation.packageInstall` for organization, project and user: `install` (the default), `ask` or `skip`.

| Setting | Type needs packages, none installed | Type does not need them |
| --- | --- | --- |
| `install` | Runs the project's install, then starts | Starts |
| `ask` | Refuses and shows the command with `--install` | Starts |
| `skip` | Starts, with a warning | Starts |

Use `runWorkspaceInstall` in `preflight.ts`. It runs pnpm only, so choose the package manager from the `packageManager` field or the lockfile, and refuse with the reason when neither names one. Install at most once at a time per folder, with the daemon's operation lock, and show "installing packages" as the launch's state. A failed install refuses the launch with the last lines of its output. `--install` and `--no-install` override the setting.

### 5. Live view

The row shows the type's name where it shows the role now. A custom type shows its own name. No layout change.

## Constraints

- One table. No list of roles with rules anywhere else.
- A preference can never give a worker orchestrator authority. Test it at the API.
- Use the existing settings components, tokens and copy style.

## Out of scope

Delivery approvals (Phase 8), and new permissions.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change.
- Typecheck of `sdk`, `cli`, `mcp`, `apps/api` and the web app.
- New tests: every row of the definition table through `run`, `delegate` and `delegate.start`; every cell of the package table; a custom type that tries to widen its base; an orchestrator launched by a person, by an orchestrator and by a worker; and a Writer that publishes in its own and in another project.
- Screenshots of the settings section on desktop and phone, in the pull request. If you cannot run the app, say so.

## Deliverables

The code, the tests and `plans/low-friction-agent-launches/reports/05-agent-types.md`.
