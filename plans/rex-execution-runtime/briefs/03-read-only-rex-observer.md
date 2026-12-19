# Launch recipes from Projects

Issue: PROJ-993
Repository: 876-projects, branch `feat/launch-recipes` from `main` (or from the PROJ-989 branch if it has not merged; say which). Do not commit.
Decisions: D01, D05, D06, D12, D13, D14.
Read `cli/src/daemon/delegations.ts` (start path), `cli/src/daemon/launch-target.ts`, `cli/src/daemon/accounts.ts`, `cli/src/harnesses/command.ts`, `cli/src/daemon/child-env.ts` (`buildChildEnv`), `mcp/src/delegate-tools.ts`, and the PROJ-989 code (`cli/src/model-catalog.ts`) first.

## Objective

`eight76 recipe --brief <id>` and the `delegate.start` workflow return everything needed to start a worker, at once, without starting, queueing or refusing it on an estimate.

## Recipe shape (SDK, `sdk/src/delivery/launch-recipe.ts`)

```ts
export const launchRecipeSchema = z.object({
  executionId: z.string(),            // created on the Run, state 'pending'
  label: z.string(),                  // equals executionId; used as the Rex block label
  machine: z.string(),
  runtime: z.enum(['rex', 't3', 'none']),
  cwd: z.string(),
  command: z.array(z.string()),       // harness command with full-access flags and the memory scope (D06)
  envFile: z.string(),                // path on the target machine, mode 0600, deleted by the wrapper (D05)
  route: z.object({ harness: z.string(), model: z.string(), effort: z.string().nullable(), account: z.string() }),
  checks: z.array(z.object({ name: z.string(), ok: z.boolean(), message: z.string().nullable() })),
  advice: z.object({
    usage: z.array(z.object({ account: z.string(), window: z.string(), usedPercent: z.number().nullable(), state: z.enum(['available', 'low', 'exhausted', 'unknown']), readAt: z.string().nullable(), stale: z.boolean() })),
    machine: z.object({ availableMemoryMb: z.number(), readAt: z.string(), runningWorkers: z.number() }),
    suggestion: z.string().nullable(),   // e.g. "codex is exhausted until 21:40; claude3 has 58% of its 5-hour window"
  }),
})
```

## Behaviour

| Situation | Result |
| --- | --- |
| Model unknown or retired (PROJ-989 lookup) | Fail at once, list valid models |
| Account not logged in on that machine (PROJ-976) | Fail at once, name the login command |
| Quota reading says exhausted | Recipe returned; `checks` has a warning; `advice.suggestion` names an alternative |
| Reading older than 5 minutes | `stale: true`; never blocks |
| Live memory below the crash floor | Fail unless `--force` |
| `--after <id>` | Recipe carries `after: [ids]`; the runner waits (Phase 4) |
| No `--worktree` | `cwd` is the given directory or the main checkout |
| Projects unreachable | Fail with a clear message. Never build an "offline" recipe with reduced access |

`eight76 delegate` in this phase prints the recipe and, for `runtime: 'none'`, runs it as today's process launch. Rex execution comes in Phase 4. The MCP `delegate.start` returns the recipe JSON plus advice.

## Tests

- Recipe for each harness in the catalog: full-access flags present, memory scope present, no secret values in `command`.
- Each row of the behaviour table.
- Run the changed test files in `cli`, `sdk`, `mcp` and `apps/api`.

## Report

Files, tests with output, and three example recipes (codex, claude, agy) with secrets removed.
