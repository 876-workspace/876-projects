# Phase 18: delivery report

**Worker:** Codex Sol high (API, MCP) then agy Claude Sonnet (UI). **Needs:** 06–08 merged and some recorded
deployments. Decision D19 (I45, I16). Text: `guidance/mcp-tools.md` (`report_delivery`), `guidance/ui-copy.md`.

## Do

1. **Introduced in.** Optional `introducedInReleaseId` on Issue (bugs only in the UI; the API accepts it on any type).
   Settable in `issue_update`, in `escaped_defect_record` (find its handler and add the optional field), and from
   Release detail ("Known regressions" list, shown only when one exists). `release_notes_context` lists open regressions
   of the unit under Known issues.
2. **Report service** `apps/api/src/modules/reports/delivery-report.service.ts`, following the existing reports
   (`report_work`, `report_health`): for a date range and optional Project/unit:
   - deployment frequency: succeeded production Deployments per week;
   - lead time: median from a change entry's merge time (PR merged time from development links, else entry `createdAt`)
     to the first succeeded production Deployment of the Release containing it;
   - change failure rate: production Deployments that ended `failed` or `rolled-back`, or whose Release has an
     `introducedIn` bug opened within 14 days, over all production Deployments;
   - time to restore: median from a failed or rolled-back production Deployment to the next succeeded one.
   Each figure returns its sample size; with fewer than 3 data points the figure is `null` with reason "Not enough
   deployments yet".
3. MCP `report_delivery`; API route beside the other reports.
4. UI: a "Delivery" tab in the existing Reports area with the four cards and a weekly series (reuse the chart component
   the other reports use).

## Tests

Fixtures with known deployments give known figures; `null` below three samples; Project filter.
