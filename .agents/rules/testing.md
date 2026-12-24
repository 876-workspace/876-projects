# Testing rules

**Read when:** writing, changing, reviewing or deleting tests.

**Skip when:** the task touches no tests.

A permanent test is code we maintain, and every agent reads it. Keep one only when it would catch a
realistic mistake that nothing else catches. Every change must be verified; verification does not
have to leave a test behind. Zero new tests is a normal result.

## What deserves a test

- **Access:** sign-in, sessions, permissions, module checks, and keeping one organization out of another's data.
- **Money:** totals, tax, discounts, rounding, currencies, payments, refunds, posting to accounts.
- **Data:** transactions, idempotency, ordering, concurrency, state changes, deletion, migrations that move data.
- **Outside input:** parsing and validating what we do not control: webhooks, imports, provider payloads, API bodies.
- **Agent runs:** delegation, cancellation, recovery, quotas and session lifecycle.
- **A real bug that was fixed.** Name the Issue in a comment: `// Regression: PROJ-1028, stale quota shown as current`.
- **Logic with real branches** that a reader could get wrong, including period boundaries and conditional screens.

## What does not

| Do not test                                          | Because                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------- |
| What TypeScript already guarantees                   | The typecheck fails first                                     |
| A constant, label, description, icon or lookup table | The test is a second copy to update                           |
| That a mock returns what the test told it to         | It passes whatever the code does                              |
| A pass-through that only forwards its arguments      | The caller's or the owner's test covers it                    |
| That a component renders, or its copy or class names | It breaks on a wording change and misses real faults          |
| React, Next.js, Zod, Prisma or browser behaviour     | Those projects test it                                        |
| Every branch, `??`, `?.` or enum member for coverage | Coverage is not a goal; there is no target                    |
| Source, SQL or CSS text searched for a string        | Use a lint rule or a repository check in `scripts/`           |
| A list of attack strings on every input              | Test them once, at the function that sanitizes or validates   |

## Before adding a test

1. Search for a test of the same behaviour. Extend that case, or add a row to its table, before adding a new `it`.
2. Test at **one layer**: the lowest one that shows the behaviour. A rule in a service is not tested again in
   its route, SDK, proxy and screen. A route test covers what the route adds: permission, parsing, status code.
3. A table row must reach a branch no other row reaches.
4. Never create a second file such as `x.edge.test.ts` or `x.advanced.test.ts` for a subject that has one.
5. Do not export a function only to test it.
6. A bug fix extends the nearest case when it can. Check that the test fails without the fix.

When you replace or delete a feature, delete its tests, fixtures and test-only exports in the same change.

## How to write one

- Assert the outcome a caller or person sees: the returned value, the stored row, the status and error code, what
  is on screen. Assert a mock call only when that call **is** the outcome (an email sent, a charge made, or
  nothing called after a refusal).
- Use exact values. `toBeDefined`, `toBeTruthy` or a bare `toHaveBeenCalled()` as the only check proves nothing.
- One behaviour per test, however many assertions that takes. Name it with a verb and the behaviour.
- Mock at the edge (network, provider, database client), not our own pure helpers.
- Share fixture builders. Put a builder used by several files beside them or in the package's test folder, with
  overrides for what each case is about.
- Keep it deterministic: fake timers and a fixed clock, no real waits, network, randomness or test order.
- Reset what you change: `vi.clearAllMocks()` in `beforeEach`; real timers, stubbed env and globals in `afterEach`.
- No `it.skip` without an Issue key. Fix it or delete it.

## Where and how to run

- Put `x.test.ts` beside `x.ts`. Name files after the subject, never after a plan phase.
- Read the package's `vitest.config.ts` and a nearby test first, and follow them.
- Run the affected files: `pnpm --filter <package> exec vitest run <paths>`. Whole suites run once, before a merge.

## Reviewing tests

Flag a new test that breaks these rules and name the fix: delete it, merge it into a named case, or move it to
one layer. Do not ask for more coverage unless a behaviour in the first list is unprotected.
