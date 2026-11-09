# Chunk 05c — Launch profiles, preflight, quota parsing

Parent brief: `briefs/05-managed-delegation-and-routing.md` — implement **§B, §C and the `parseQuotaReset` part of §D only**.
Depends on: 05b.

Files you own: `cli/src/daemon/profiles.ts`, `cli/src/daemon/preflight.ts`, `cli/src/daemon/quota.ts` (+ tests), `cli/src/cli.ts` (`eight76 profiles …` only), `cli/README.md` (profiles section). Move existing preflight helpers out of `cli/src/launch.ts` only if Phase 04 has not already; never copy them.
Not in this chunk: route suspension calls, fallback, `startDelegation`, MCP.

Done when:

- `~/.876/profiles.json` is validated (Zod) and resolved in the brief's order, skipping suspended routes (route health read through the SDK).
- Preflight returns the typed codes from §C without calling any model; `install: true` handling exists as a function the next chunk can call.
- `parseQuotaReset` handles every literal case listed in §D (tests use those strings).
- `eight76 profiles list|add|remove|check` work against a temp HOME in tests.
- Error messages for these codes come verbatim from `guidance/errors.md`.

Tests to run: the new CLI tests; CLI typecheck once.
Report: `reports/05c-profiles-preflight-report.md`
