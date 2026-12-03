# Documentation

Issues: PROJ-297, PROJ-295, PROJ-296.
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Read `AGENTS.md`, `cli/README.md` and the plan `plans/keepalive-and-organization-views/plan.md` first.
Never open or read token files: `oauth_creds.json`, `antigravity-oauth-token`, `.credentials.json`, or token fields in `auth.json`.
Write your report to `plans/keepalive-and-organization-views/reports/` and finish with the execution report.

## Objective
Pages in 876 Projects explain the keep-alive, account names, and the board, live view, queue and Fleet scopes, written from the merged code.

## Steps
1. Read the merged diff of Phases 1 to 4.
2. Write pages: "Keep usage windows running" (preferences, what is pinged, cost, how to check), "Account names in Fleet" (what is read, masking, opt-in), "Board, live view, queue and Fleet" (who sees what, board JSON fields with an example).
3. Publish with the `docs.write` workflow to the PROJ project. No docs files in the repository.
