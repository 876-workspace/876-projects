# Launch answers and launch rights

## Objective

A launch says truthfully whether it started and why it did not, leaves nothing open when refused, and gives orchestrators and documentation writers the rights they need.

## Scope

- `apps/api/src/modules/delivery/delivery.delegation-service.ts`, `delivery.managed-delegation-service.ts`, `delivery.worker-authorization.ts`, `apps/api/src/http/errors.ts`
- `sdk/src/agent-authority.ts`
- `cli/src/cli.ts`, `cli/src/daemon/run-command.ts`, `delegations.ts`, `launch/access.ts`, `launch/token.ts`, `launch-confirmation.ts`
- The tests beside these files

## Requirements

### 1. Refused and short-lived launches

- A refused launch ends its execution as failed with the reason, also when the API or the daemon refused it. It never appears among the unfinished children of its launcher. A test covers each step after the execution is created.
- A worker that ends within 15 seconds of its start, without a report, is a failed launch: `ok: false`, `state: refused`, and the tool's own last message as the reason, without secrets. Today `eight76 run --json` answers `ok: true` with state `exited`. The command waits for that check, unless `--no-confirm` is given. `delegate` already has `--confirm-timeout`: use one mechanism for both.

### 2. Clear answers

- `projects/delegation-capability-invalid` comes from four places in `delivery.delegation-service.ts`. Each names what is out of scope: the missing rights by name, or the Issue that the launcher's session does not cover, and the option that fixes it. Never name an Issue that the caller may not read.
- When the Brief's Issue differs from the Issue of the calling session, the launch uses the Brief's Issue if the caller's rights cover it. Launching from a session on another Issue of the same delivery works without `--issue`.
- `--help` and `-h` work on every command and subcommand of `eight76`, print its usage and exit with 0. Test it in a loop over the command table.
- A free-text launch names its Brief after `--title`, else the first sentence of the task, else the Issue. `deriveTaskBriefTitle` takes the Issue's title first today, so a Run lists many equal Briefs.

### 3. Rights of a launched orchestrator

- An orchestrator launched by a person, or by a session with orchestrator rights, gets a token with orchestrator scope. Today it gets a worker's token: creating a Goal, an Issue or a comment on another Issue of the delivery is refused. `delivery.delegation-service.ts` and `resolveLaunchCapabilities` already know both scopes; find where the role is lost. Its rights cover the project of its Goal or Plan.
- A session with a worker's token still cannot launch an orchestrator or give a right it does not hold.
- The launch output lists the rights that go beyond a plain worker's.

### 4. Rights of a documentation writer

`docs.write` needs `documentation.manage`, which workers do not have, so a launched writer can check pages but not publish them. A launch with the role `documenter` gets that one right, for the project of its Issue only, when the launcher holds it.

## Constraints

- Do not commit, push, stash, switch branches or start agents. The orchestrator commits after a review.
- No compatibility paths, second lists or version fields.
- Follow the testing rules in `.agents/rules/code`. Write only tests that catch a realistic mistake, and never weaken one to make it pass.
- Claude Duet builds Phases 1 to 12 at the same time, and changes some of the same files. Keep each change small and local, and do not reformat or move other code.
- The options and roles keep their present names. Phase 5 renames `--role`.
- Permission checks stay in the API and fail closed.

## Out of scope

The full launch check, and agent types.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change. Run packages that do not depend on each other at the same time.
- Typecheck of each package you touch, with `NODE_OPTIONS=--max-old-space-size=4096`.
- New tests: an orchestrator launched by a person, by an orchestrator and by a worker; a documenter that publishes in its own and in another project; a refusal at each step after the execution was created; a tool that ends at once, with a fake binary.

## Deliverables

The code, the tests and `plans/low-friction-agent-launches/reports/15-launch-answers-and-launch-rights.md`, with Summary, Changes, Changed files, Verification, Deviations and Known limitations.
