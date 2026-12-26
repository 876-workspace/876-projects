# My Work without waiting for reminders

Issues: PROJ-1443, PROJ-1449. Report: `reports/10-my-work-without-waiting-for-reminders.md`

## Objective

My Work answers within 0.5 seconds. The to-do reminder names the current item. Follow `guidance/01-worker-rules.md`. This rule wins over the launch prompt: never run `eight76 check --changed` or a full suite.

## Measured live on 2026-12-26, read only

| Part of `getMyWork` | Time |
| --- | --- |
| Issues | 102 ms |
| Goals | 67 ms |
| The call `GET /v1/organizations/:id/reminders` to Work | 547, 816 and 656 ms |
| The first service token from Core | 1129 ms, then reused |

The parts already run together, so the whole answer waits for Work. The organization had no reminders. The health check of Work answers in 240 to 350 ms from the same place.

## Scope

- 876-projects, in your checkout: `apps/api/src/modules/calendar`, `apps/api/src/providers`, the client of My Work in `src`, `cli/src/integration/hook-todos.ts` and `hook-run.ts`
- 876, in `/root/wt/cal-14`, only after a fresh branch `fix/work-reminder-list-time` from `origin/main`: `apps/work-api/src/modules/reminders`, `apps/work-api/src/http/auth`, `packages/projects-provider-876/src/providers/work`

## Requirements

1. The first answer of My Work never waits longer for another service than for its own data. Choose the smallest change that holds, and say why. Compare at least these: the page reads reminders in a request of their own and shows them when they arrive; the API gives Work a short time and answers with `sectionErrors` for reminders; Projects keeps the reminders of its own records, so that it knows when there are none.
2. A person never sees "no reminders" while they are still being read, or when Work did not answer.
3. Read the path of `GET /reminders` in Work from the request to the answer: each check of the credential, the scope, the person and the tenant, and each query. List every step that waits for another and could run beside it, and every answer that is asked again for each request and could be kept for a short time. Repair what is safe. A permission that was taken away must stop working within the time it does today.
4. The provider asks only for what My Work needs: the person's scheduled reminders up to the end of tomorrow, in one call. Work has to support the filter.
5. A service token is asked for before the old one ends, not by the first person after it ended.
6. The to-do reminder (`todoReminder`): after two updates at the same moment it names the item of the newest list. See PROJ-1449 for what happened. A test runs two updates at once.

## Limits

Port 5432 holds live data: never connect to it, and call no live service. Measure with a scratch database on 127.0.0.1:55439 and a made-up delay of 300 ms for each call to Work and Core. The orchestrator measures live after the release.

## Cases to test

| Case | Expected |
| --- | --- |
| Work takes 2 seconds | The first answer of My Work comes within its own time |
| Work does not answer | My Work shows everything else and says that reminders could not be read |
| No reminders | Nothing is shown, after Work said so |
| A reminder due tomorrow, one next week | Only the first is asked for |
| A person who lost the permission | Refused as today |

## Verification

The changed tests in both repositories, the typechecks of `apps/api`, `cli` and the web application of Projects, and of `@876/work-api` and the provider in 876. Before and after times with the made-up delay.
