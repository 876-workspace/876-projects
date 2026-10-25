# Phase 5 verification (PROJ-7)

Verified on 2026-10-25 in the flattened working tree. The four workspace
importers are `.`, `sdk`, `mcp`, and `cli`. No commit, push, deployment,
production migration, or external launcher update was performed.

The web total includes the original 3,923 tests plus 12 folded session-cookie
tests and five folded AI brand component tests. SDK contract tests and folded
shared-contract tests retain separate Vitest configurations.

The initial frozen offline install needed a lockfile refresh. The final
`pnpm install --offline` used the existing store and completed successfully.
No store was copied during this resumed run.

## `pnpm install --offline` — exit 0

```text
Scope: all 4 workspace projects
Already up to date
Done in 613ms using pnpm v11.3.0
```

## `NODE_OPTIONS=--max-old-space-size=8192 pnpm -s typecheck` — exit 0

```text
$ node src/server/scripts/prisma-generate.mjs
Loaded Prisma config from prisma.config.ts.

Prisma schema loaded from prisma/schema.

✔ Generated Prisma Client (7.9.1) to ./src/server/db/generated/prisma in 3.44s

$ tsc --noEmit
$ tsc --noEmit
$ tsc --noEmit
```

## `pnpm --filter @876/projects exec vitest run` — exit 1

```text
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 135 passed (136)
      Tests  1 failed | 1244 passed (1245)
   Start at  11:34:48
   Duration  64.47s (transform 13.02s, setup 0ms, import 97.94s, tests 19.33s, environment 70ms)

undefined
/root/projects/876-projects-sol2/sdk:
[ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL] Command failed with exit code 1: vitest run
```

The only failure in this suite is the supplied baseline `ISSUE_PRIORITIES` ordering assertion.

## `pnpm --filter @876/projects-mcp exec vitest run` — exit 0

```text
 Test Files  55 passed (55)
      Tests  500 passed (500)
   Start at  11:34:11
   Duration  29.99s (transform 6.51s, setup 0ms, import 58.48s, tests 18.96s, environment 10ms)
```

## `pnpm exec vitest run --config vitest.config.ts` — exit 0

```text
 Test Files  552 passed (552)
      Tests  3940 passed (3940)
   Start at  11:45:53
   Duration  365.54s (transform 18.60s, setup 94.24s, import 172.06s, tests 190.30s, environment 522.97s)
```

## `NODE_OPTIONS=--max-old-space-size=8192 pnpm build:next` — exit 0

```text
├ ƒ /settings/workflows/[workItemTypeId]
├ ƒ /task-lists/[taskListId]/edit
├ ƒ /task-lists/new
├ ƒ /time
├ ƒ /time/approvals
└ ○ /unavailable


○  (Static)   prerendered as static content
ƒ  (Dynamic)  server-rendered on demand
```

The final build compiled, completed TypeScript checking, and generated all
125 static pages. An earlier attempt without the larger heap compiled but
exhausted Node's default heap during TypeScript checking. Existing Sentry
instrumentation warnings remain visible in the build log.

## `pnpm test:api` — exit 1

```text
 Test Files  1 failed | 347 passed | 23 skipped (371)
      Tests  1 failed | 4415 passed | 188 skipped (4604)
   Start at  11:34:46
   Duration  313.94s (transform 41.97s, setup 171.41s, import 551.65s, tests 54.31s, environment 185ms)

[ELIFECYCLE] Command failed with exit code 1.
```

One execution-attribution assertion remains: `modelIconKey` is `null` where
the test expects `providers/openai`. No `EPERM listen` occurred in this runner.
The 188 guarded database tests remain skipped. Identity/resolver/manifest logic
was compared read-only with original HEAD and is unchanged apart from imports;
no baseline API test run was performed in the original tree.

## `pnpm test:shared` — exit 1

```text
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 89 passed (90)
      Tests  1 failed | 2137 passed (2138)
   Start at  11:46:42
   Duration  14.72s (transform 3.64s, setup 0ms, import 12.93s, tests 3.77s, environment 21ms)

undefined
/root/projects/876-projects-sol2/sdk:
[ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL] Command failed with exit code 1: vitest run --config vitest.shared.config.ts
[ELIFECYCLE] Command failed with exit code 1.
```

The folded Billing catalog assertion expects 170 entries but receives 171; its assertion is unchanged from original HEAD.

## `pnpm --filter @876/agent-runtime exec vitest run` — exit 0

```text
 Test Files  8 passed (8)
      Tests  94 passed (94)
   Start at  11:24:22
   Duration  7.63s (transform 7.26s, setup 0ms, import 15.13s, tests 2.35s, environment 8ms)
```

## `pnpm check:instructions` — exit 0

```text
$ node scripts/check-instructions.mjs
Instruction hygiene passed: 53 rule files, 6 indexes, 0 local instruction files.
```

## `pnpm build:api` — exit 0

```text
ESM dist/server/chunk-4AB73OY7.js.map                     1.19 MB
ESM dist/server/chunk-HJN5J7DL.js.map                     3.60 MB
ESM dist/server/chunk-LXCOGH2O.js.map                     3.87 MB
ESM ⚡️ Build success in 1009ms
```

## `independent API artifact import` — exit 0

```text
Independent API artifact: Express app exported without starting a listener.
```

## `published SDK ESM import` — exit 0

```text
Published ESM import: issues.list and auth.login available; runtime dependency: zod.
```

## `development source-condition import` — exit 0

```text
Development source condition: SDK TypeScript and Express entry load without built SDK exports.
```

## Package verification

The SDK built successfully and its normal `pnpm pack` lifecycle ran the build.
The packed metadata has name `@876/projects`, version `0.1.0`, AGPL-3.0-only,
compiled exports/declarations, and `zod` as its only runtime dependency.
The tarball contains neither workspace dependencies nor test fixtures, and all
relative declaration imports resolve inside the package. MCP and CLI builds
also completed; both manifests are publishable executables with public access.

## Old → new paths

| Old | New |
| --- | --- |
| `apps/projects/src/` | `src/` |
| `apps/projects/public/` and web configs | `public/` and root configs |
| `apps/projects-api/src/` | `src/server/` |
| `apps/projects-api/prisma/` | `prisma/` |
| `apps/projects-api/prisma.config.ts` | root `prisma.config.ts` |
| `apps/projects-api/scripts/` | `src/server/scripts/` |
| `apps/projects-mcp/` | `mcp/` |
| `packages/projects/` | `sdk/` |
| `packages/agent-runtime/` | `cli/` |
| Other internal package contracts | `sdk/src/shared/<former-package>/` |
| Other internal service clients | `src/server/providers/<former-package>/` |
| AI branding presentation/assets/scripts | `src/ai/branding/` |

## Vercel settings to change

See [deployment settings](deploy.md) for environment and migration prerequisites.
Both projects must clear their former app Root Directory and use the repository
root (`.`), Node 22.x, and `pnpm install --frozen-lockfile`. Remove old Ignored
Build Step overrides. Root `vercel.ts` selects the framework and retains API
cron jobs using the per-project `PROJECTS_DEPLOY_TARGET` variable.

| Project | Framework | Build | Output | Deployment target |
| --- | --- | --- | --- | --- |
| `876-projects` | Next.js | `pnpm build:next` | framework default `.next` | `web` or unset |
| `876-projects-api` | Express | `pnpm build:api:deployment` | framework function output, no static directory override; artifact `dist/server` | `api` |
