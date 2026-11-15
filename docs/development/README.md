# Development

Use Node 22.13+ and pnpm 11.3.0. The four workspaces are `.`, `sdk`, `mcp`,
and `cli`. The root manifest owns both Next.js and Express; the API remains
a separate process and deployment.

```sh
pnpm install --offline
pnpm generate
pnpm dev
```

Copy `.env.example` to an ignored root environment file for the web host and
`src/server/.env.example` to `src/server/.env` for the API. Provider origins,
including `API_URL`, belong only to the API. The web, MCP, and CLI use
`PROJECTS_API_URL`. Keep service keys out of browser code.

Unset provider selectors are `local`; hosted deployments set `876` explicitly
(`deploy/876-hosted.env.example`). A hosted distribution substitutes private
modules with `PROJECTS_EXTENSIONS_ENTRY` (web) and `PROJECTS_PROVIDERS_ENTRY`
(API). Both apply identically in `pnpm dev:web`/`pnpm dev:api` and the builds:
the web runs webpack in both (`next dev --webpack`, `next build --webpack`), so
one webpack plugin substitutes the entry (Turbopack cannot resolve the `.js`
import specifiers used in source, so it is not used); the API dev script registers a Node loader
(`apps/api/scripts/hosted-providers-loader.mjs`) that shares its matching rule
(`scripts/hosted-substitution-rule.mjs`) with the tsup plugin. Entry paths
resolve against the working directory.

Further build-time slots follow the same rule: `PROJECTS_API_EXTENSIONS_ENTRY`
(API routers, guidance sources, jobs), `PROJECTS_MCP_EXTENSIONS_ENTRY` (MCP tool
packs) and `PROJECTS_SCHEMA_EXTENSIONS_DIR` (extension-owned Prisma schema and
migrations, composed into the gitignored `apps/api/prisma/.composed/`). See
[hosted extensions](../architecture/projects-hosted-extensions.md) and run
`pnpm verify:extension-slots` to prove them.

The TypeScript API/MCP commands select the `projects-source` export condition.
Web development builds the SDK before starting Turbopack; rebuild the SDK after
editing its source during a running web development session.

`pnpm build:next` builds the web app into `.next`; `pnpm build:api` generates
Prisma and builds `dist/server/{server,index}.js`. `server.js` is the Vercel
Express entrypoint; it exports the compiled app without starting a listener.
Use `pnpm start:api` for a standalone Node listener.

Verification commands:

```sh
NODE_OPTIONS=--max-old-space-size=8192 pnpm -s typecheck
pnpm --filter @876/projects exec vitest run
pnpm --filter @876/projects-mcp exec vitest run
pnpm test:web
pnpm test:api
pnpm test:shared # folded contract suites
pnpm build:next
pnpm check:instructions
```

The SDK's historical `ISSUE_PRIORITIES` order assertion is a known baseline
failure. Report actual suite output and distinguish it from new failures.
API tests that need a listener can fail with `EPERM` in restricted runners;
the orchestrator must run them in a runner that permits listening.

## SDK and ownership

`sdk/` is the only public SDK, `@876/projects`. It exposes
`createProjectsClient()` and resource methods such as `projects.issues.list()`
and `projects.auth.login()`. Its default npm exports are compiled JavaScript
with declarations; repository tools use the `projects-source` export condition.

Contracts and transport primitives shared by adapters live in
`sdk/src/shared/`; outbound service clients live in `src/server/providers/`.
Core identity and Billing still belong upstream. The original SDK suite and
folded shared-contract suites have separate Vitest configs; `pnpm test:shared`
runs the latter. React branding is at
`src/ai/branding/react/`; its shared manifest and identity resolver are in
`sdk/src/shared/ai-branding/`. Brand assets and generation tools remain at
`src/ai/branding/{assets,scripts}/`.

Build publishable packages with `pnpm --filter @876/projects build`,
`pnpm --filter @876/projects-mcp build`, and
`pnpm --filter @876/agent-runtime build`. Publishing and deployment are
separate authorized actions. See [deployment](deploy.md).

## Local MCP launcher

`scripts/876-projects-mcp` is the source of the shared launcher
(`/root/.local/bin/876-projects-mcp`; install a copy of this file there).
By default it builds only from a clean, detached checkout of `origin/main`
that it owns (`PROJECTS_MCP_CHECKOUT`, default
`~/.cache/876-projects-mcp/checkout`), never from a developer's working branch.
Each start fetches (at most every `PROJECTS_MCP_FETCH_TTL` seconds, default
300), resets that checkout to `origin/main`, installs with
`--frozen-lockfile` when it moved, rebuilds when the revision changed, and
records the built commit in `<snapshot>/REVISION`. If the network is down it
keeps serving the last build. `PROJECTS_MCP_DIR` is the explicit developer
override and builds that `mcp/` directory as-is (revision gets `-dirty` when
it has edits).

## MCP client compatibility

The MCP sends `x-projects-client`, `x-projects-client-revision` and
`x-projects-client-version` (its `package.json` version) on every API request. `/health` and every response
expose the supported floor (`minClientVersion`, `x-projects-min-client-version`).
A client whose version is below the minimum receives HTTP 426
`projects/client-outdated` with the update instruction instead of
`projects/invalid-response`; clients sending no version are served and marked
`unidentified`. The MCP `doctor` (`pnpm --filter @876/projects-mcp doctor`) reports the build revision and warns when
the API requires a newer version. Configure `PROJECTS_MIN_CLIENT_VERSION` (default `MIN_CLIENT_VERSION = '0.0.0'` in
`sdk/src/client-compat.ts`) when raising the supported client floor.
Guidance responses now ignore additive fields (the pre-#99 strict schemas
rejecting scoped guidance fields were the root cause of
`projects/invalid-response`).

## Path map

| Before                                    | After                                    |
| ----------------------------------------- | ---------------------------------------- |
| `apps/projects/src/`                      | `src/`                                   |
| `apps/projects/public/` and web configs   | `public/` and repository root            |
| `apps/projects-api/src/`                  | `src/server/`                            |
| `apps/projects-api/prisma/`               | `prisma/`                                |
| `apps/projects-api/scripts/`              | `src/server/scripts/`                    |
| `apps/projects-mcp/`                      | `mcp/`                                   |
| `packages/projects/`                      | `sdk/`                                   |
| `packages/agent-runtime/`                 | `cli/`                                   |
| Other internal packages' shared contracts | `sdk/src/shared/<former-package>/`       |
| Other internal packages' service clients  | `src/server/providers/<former-package>/` |
| AI branding React, assets and scripts     | `src/ai/branding/`                       |
