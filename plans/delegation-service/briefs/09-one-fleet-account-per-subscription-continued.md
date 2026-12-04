# One fleet account per subscription, continued after quota stop

Issue: PROJ-284. Decisions: D06. Continues Brief 03, which you must read in full first.
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Read `AGENTS.md` and `cli/README.md` first. Never read token files.

## Why this Brief exists
The Brief 03 worker (claude3 Sonnet, execution agex_01a23d4bc5f572729deffcb680f5a0ae) stopped at about 19:25 UTC on 2026-12-03 when its quota ran out. Partial report agexrpt_01a23d5794d771b09500b874a4daf5a9. Its edits are uncommitted, mixed with Brief 08's files.

## Its files
`apps/api/src/modules/delivery/{delivery.machine-controller,delivery.machine-service,delivery.managed-delegation-service,delivery.quota-windows,delivery.schemas,delivery.usage.test}.ts`, `cli/src/daemon/accounts*.ts`, `cli/src/daemon/processes.ts`, `cli/src/env.ts`, `cli/package.json`, `pnpm-lock.yaml`, `sdk/src/{delegations,delegations.test,fleet-digest,machines,machines.test}.ts`, `sdk/src/resources/machines.ts`, `src/app/api/delivery/fleet/route.ts`.

## Steps
1. Read the partial report, then the diff of the files above. Compare against Brief 03's Target shape; list each item done, partial or missing.
2. Check `cli/package.json` and `pnpm-lock.yaml`: a new dependency needs a reason in the report; remove it if unused.
3. Finish the missing items. Must hold at the end: an agy account read on hz-main and foxy-boxy groups into one fleet account (link by account reference across machines); `eight76 accounts disable <name>` and `enable` set the `disabled` status, and disabled accounts are hidden from launch choice and shown as paused; `eight76 fleet status` prints one line per subscription.
4. Run `pnpm --filter @876/projects-cli test -- accounts`, the delivery usage tests in `apps/api`, `pnpm --filter @876/projects-sdk test -- machines delegations`, and the typechecks for cli, sdk and apps/api.

## Don't touch
Brief 08's files (see its list) and `src/design-system/theme/tokens.css`.
