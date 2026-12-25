# Delivery database suite

Issue: PROJ-1397 · Report: `plans/release-branch-tests/reports/02-delivery-database-suite.md`

## Objective

`vitest.delivery-db.config.ts` passes on the release branch, and each repair is at the cause.

## Current state

The run of 25 December on `6daa29f62` had 23 failures in 13 files: `/root/wt/.chk/release/db-delivery.log`. About half are timeouts from a loaded machine. The others are assertions, among them three `404` for `200`, `'codex-cli'` for `'codex'`, and `[]` for one item. Nineteen of the names also fail on older branches.

## Requirements

- [ ] Run each failing file alone. List which fail for a reason other than time.
- [ ] For each of those, find whether the product or the test is wrong. A test of who may read or do something (`delivery.worker-auth`, `work-handoffs.agent-logs`) is a product question first: explain it before you change anything there.
- [ ] Repair the cause. Don't skip a test, weaken an assertion or raise a timeout to hide slow code. A setup step that is only slow may get a longer hook timeout.
- [ ] The report has one row per failure: cause, product or test, repair.

## Constraints

- Follow `AGENTS.md`. Change nothing else. Don't touch `cli/`: another worker has it.
- The test database is `postgresql://postgres@127.0.0.1:55438/delivery_test`. Create your own copy on that server if another run uses it. Port 5432 is a live database: never connect to it.
- Don't commit, push or start other agents.

## Verification

The whole delivery database suite once at the end, the unit tests beside each file you changed, and the API type check with `NODE_OPTIONS=--max-old-space-size=12288`.

## Deliverables

The uncommitted change and the report.
