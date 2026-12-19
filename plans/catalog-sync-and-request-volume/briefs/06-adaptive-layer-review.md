# Adaptive layer review and integration

Review and integrate the eight Duet adaptive-layer phases (PROJ-978..985) so the orchestrator can merge them into `main` and release them with this delivery.

## Where

Work only in `/root/rel-projects-duet` on powerhouse, branch `review/adaptive-layer` (checked out at `origin/feat/projects-adaptive-layer-8-docs`, which contains all eight stacked phases: PRs #431, #433, #434, #437, #440, #447, #448, #449 on 876-workspace/876-projects). Do not touch `/root/projects/876-projects`; other workers use it. Do not commit or push; the orchestrator does.

## Steps

1. `git merge origin/main` (the branch is behind main). Resolve conflicts keeping both sides' intent; main wins on API, CLI and SDK code, the branch wins on adaptive UI files. List every conflict you resolved and how.
2. `pnpm install --frozen-lockfile` (if the lockfile conflicts, regenerate with `pnpm install` and report it).
3. Review the full diff against `origin/main` for correctness: broken imports, dead code left behind by the replaced pages (pre-launch: no compatibility shims, delete old code), auth/permission checks removed from pages, data fetching that adds per-row requests (N+1) — the API is under connection pressure, so flag and fix any new per-item fetch loops, client polling under 15 s, or duplicated requests.
4. Run and make pass: web typecheck (`pnpm --filter <web package> exec tsc --noEmit`), the web unit tests touched by the diff, `pnpm lint` on changed files. Known pre-existing CI failure: `src/lib/auth/shared-session-cache.ts` TS2307 `cloudflare:workers` — fix it by adding the Workers types reference for that file if trivial, otherwise report it.
5. Fix defects you find in place. Keep design as Duet built it; do not restyle.

## Report

Final report: merge conflicts and resolutions, defects found and fixed (file:line), defects left (with reason), exact check commands and results, and an accept/reject recommendation per phase.
