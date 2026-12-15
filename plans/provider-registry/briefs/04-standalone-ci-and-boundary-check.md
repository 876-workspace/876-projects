# Add the standalone CI job and the private-boundary check

## Objective

Every pull request to the Projects repository installs, builds and tests the public code with no private package, and fails if a private name appears outside the allowlist.

Tracking: Issue PROJ-827; plan "Provider registry without hosted-specific code", Phase 4; branch `feat/provider-registry/phase-4` → pull request into `feat/provider-registry`.

## Read first

Decision D05; Phase 3 report. Existing workflows in `.github/workflows/` (copy the Node and pnpm setup from `projects-migrations.yml`), `package.json` scripts, `scripts/check-api-workspace.mjs` (pattern for a repository check script with a `node --test` test).

## Requirements

1. `scripts/check-private-boundary.mjs` with a test `scripts/check-private-boundary.test.mjs`: scans tracked files (`git ls-files`) under `src/`, `apps/`, `sdk/src/`, `mcp/src/`, `cli/src/`, `scripts/`, excluding `*.test.*`, `__tests__/`, `plans/`, `dist/`; flags the D05 patterns; skips matches covered by `scripts/private-boundary-allowlist.json` (glob `path` plus `pattern`); exits 1 listing `path:line: pattern`. An allowlist entry without `issue` matching `/^[A-Z]+-\d+$/` is itself an error.
2. `scripts/private-boundary-allowlist.json` with the D05 initial entries. The `mcp/src/**` and `cli/src/**` entries use `"issue": "PROJ-0"` as a placeholder; the orchestrator replaces it with the real Issue key before merge (note this in the report).
3. `package.json` script `check:private-boundary`.
4. `.github/workflows/standalone.yml`, on `pull_request` and `push` to `main`:

```yaml
jobs:
  standalone:
    runs-on: ubuntu-latest
    services:
      postgres: # image postgres:17, db projects_test, healthcheck pg_isready
    env:
      PROJECTS_PROVIDER_PACKAGES: ''
      DATABASE_URL: postgresql://postgres:postgres@localhost:5432/projects_test
    steps:
      # checkout, pnpm setup, node 22, pnpm install --frozen-lockfile
      - run: test ! -d node_modules/@876/projects-provider-876
      - run: pnpm check:private-boundary
      - run: pnpm --filter @876/projects build
      - run: pnpm --filter @876/projects typecheck
      - run: pnpm exec tsc --noEmit -p tsconfig.json
      - run: pnpm --filter @876/projects-api exec prisma migrate deploy
      - run: pnpm --filter @876/projects-api exec vitest run src/providers src/configuration
      - run: PROJECTS_TEST_DATABASE_URL=$DATABASE_URL node scripts/verify-self-hosted.mjs
```

Check how `verify-self-hosted.mjs` expects its database (it requires a loopback host and a name containing `test`) and adjust the service to match. If any step cannot pass on the current branch for a reason outside this plan (for example the API type check, PROJ-866), leave that step out and list it in the report with the Issue.

## Constraints

- No secrets in the workflow. No private registry access.
- Keep the job under 15 minutes; report its measured duration if you can run it (for example with `act`), otherwise say it was not run.

## Out of scope

- The full API type check (joins when PROJ-866 closes).

## Verification

`node --test scripts/check-private-boundary.test.mjs` with cases: a hit fails, an allowlisted hit passes, an entry without an Issue fails, test files are skipped. `pnpm check:private-boundary` passes on the branch. Workflow syntax checked with `actionlint` if available.

## Deliverables

- Pull request into `feat/provider-registry` titled `ci: Build and test standalone Projects with no private package`.
- Report at `plans/provider-registry/reports/04-standalone-ci-and-boundary-check.md`.
