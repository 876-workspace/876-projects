# Delegate command, launch holds and fleet accounts documentation

Issue: PROJ-281
Output: 876 Projects docs in the PROJ project, through the `docs.write` workflow. Change no repository file.

Read `.agents/skills/engineering-handbook/SKILL.md` (if present) and `cli/README.md`, then the merged code on `feat/delegation-service-defaults` and the reports in
`plans/delegation-service/reports/`. Write Stripe-style pages:

1. **Delegating a worker:** the short command (`eight76 delegate <harness> --brief <id> --model <m>
   --effort <e> [--account <name>]`), how eight76 picks the install, the full-access flag per harness, the
   parent it attaches to, and the launch confirmation output and exit codes.
2. **Launch holds:** what refuses, holds or only warns, with the reason codes.
3. **Watching workers:** how the daemon tracks each worker's process, the end reasons (`completed`,
   `exited-without-report`, `quota`, `invalid-model`, `auth`, `cancelled`, `oom`, `crash`, `lost`), what
   `eight76 wait` returns for each, and that `fleet board` refreshes local processes first
   (`cli/src/daemon/engine.ts`, `watcher.ts`, `fleet-command.ts`, `launch-confirmation.ts`).
4. **Claude sub-agent sessions:** how Agent-tool sub-agents appear, their titles and activity
   (`cli/src/integration/hook-*.ts`).
5. **Fleet accounts:** how installs become one account (identity, links), how to disable a lapsed
   subscription, and where harness failure messages are listed.

Every claim matches the code; name the files. Update existing pages on delegation and the fleet instead of
adding duplicates.

Sources per page: the files named, `cli/src/cli.ts` usage text for exact flags, and the reports
`01`..`13` in `plans/delegation-service/reports/`. Don't read unrelated packages.
Report: `plans/delegation-service/reports/06-documentation.md` with the page titles and ids.
