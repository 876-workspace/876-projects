# Brief: finish the session_start transaction fix

Checkout: /root/projects/876-projects-c, branch fix/session-start-transaction (uncommitted WIP is yours to finish).

Problem: `session_start` ran one ~5 s interactive Prisma transaction (issue + run + execution + tasks), which hit the transaction timeout and returned 500s. The WIP in
`src/server/modules/agent-sessions/agent-session.service.ts` and `agent-session.repository.ts` shortens that transaction; `src/server/http/errors.ts` maps the timeout to a typed error.

Done when:
1. `pnpm exec vitest run --config src/server/vitest.config.ts src/server/modules/agent-sessions src/server/modules/delivery` passes. 7 tests in `agent-session.service.test.ts` fail now; most likely the test doubles don't match the new repository calls. Update the tests only where the old expectation no longer holds; keep the "one transaction" guarantee for the issue/run/execution writes unless you can show the split is still safe. Do not delete assertions just to go green.
2. `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p src/server/tsconfig.json` exits 0.
3. No `eslint-disable` added.
Do not commit, push, or touch other checkouts. Finish with a short report: what changed, why, test counts before/after.
