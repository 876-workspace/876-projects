# Fleet setup and discovery

Project: PROJ
Issue: PROJ-288
Goal: Fleet machines, accounts and quotas

Owner, 2026-12-03: every machine, harness installation and subscription should be a database record, and a
first-time user's agent should set up 876 Projects from a setup skill: connect, set up every harness on every
machine, find every subscription, publish it all, check each harness with its cheapest model, and fill gaps.
Deterministic commands come first; the agent fills only what they could not. The delegation service and agents
both keep the records current.

## Summary

Machines exist as records but keep operating system facts in JSON, and harness installations exist only inside
a JSON inventory. `eight76 setup` sets up MCP and hooks, but interactively, with no report and no check that a
harness works. This plan adds the records, turns setup into a reported, non-interactive discovery run, adds
harness checks that clean up after themselves, and writes the setup skill. Work happens on branch
`feat/delegation-service-defaults` in `/root/wt/delegation-service`, after the delegation-service plan's workers.

## Decisions

- D01 Deterministic discovery first, agents fill gaps through the same records
- D02 Harness installations as records, and machine facts as columns
- D03 Harness checks with the cheapest model under a temporary Issue
- D04 Standing approval to file public GitHub issues

## Phases

### Phase 1
Machines and harness installation records. Brief 01. Covers PROJ-291.

### Phase 2
Setup discovery run. Brief 02. Covers PROJ-292 and the discovery part of PROJ-288. Runs after Phase 1.

### Phase 3
Harness checks during setup. Brief 03. Covers PROJ-293. Runs after Phase 2 and after the delegation-service
plan's Phase 5, because it launches through the short delegate command.

### Phase 4
Setup skill. Brief 04. Covers PROJ-294. Runs after Phase 3.

### Phase 5
Documentation. Brief 05.

## Risks

- Phase 1 adds a migration. Dev and production share the database; the migration is additive with a backfill
  and drops nothing that is not copied first.
- Harness checks spend a little quota on every installation; they use the cheapest model at the lowest effort
  and run only when asked.

## Verification

Scoped tests and typecheck per phase. Before the pull request, the orchestrator runs `eight76 setup --json` and
`eight76 setup check --harness claude` on hz-main and confirms no test records remain.
