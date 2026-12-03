# Delegate command, launch holds and fleet accounts documentation

Issue: PROJ-281
Output: 876 Projects docs in the PROJ project, through the `docs.write` workflow. Change no repository file.

Read the handbook, then the merged code on `feat/delegation-service-defaults` and the reports in
`plans/delegation-service/reports/`. Write Stripe-style pages:

1. **Delegating a worker:** the short command (`eight76 delegate <harness> --brief <id> --model <m>
   --effort <e> [--account <name>]`), how eight76 picks the install, the full-access flag per harness, the
   parent it attaches to, and the launch confirmation output and exit codes.
2. **Launch holds:** what refuses, holds or only warns, with the reason codes.
3. **Fleet accounts:** how installs become one account (identity, links), how to disable a lapsed
   subscription, and where harness failure messages are listed.

Every claim matches the code; name the files. Update existing pages on delegation and the fleet instead of
adding duplicates.
