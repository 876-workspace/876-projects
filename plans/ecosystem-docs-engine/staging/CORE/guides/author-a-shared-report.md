---
title: Add a report to an 876 application
summary: Define a code-owned report, register it, implement a service executor, gate module availability, and verify golden and reconciliation tests.
layer: guides
kind: how-to
sources:
  - packages/core/src/reports/definition.ts
  - packages/core/src/reports/registry.ts
  - packages/billing/src/reports/sales.ts
  - packages/billing/src/reports/registry.ts
  - apps/billing-api/src/modules/reporting/report-run.service.ts
  - apps/billing-api/src/modules/reporting/report-catalog.service.ts
replaces:
  - /root/projects/876/docs/reporting/authoring-guide.md
---

# Add a report to an 876 application

Built-in 876 reports are defined in code, executed by the service that owns the underlying data, and rendered through shared report presentation components. Never seed standard report definitions into per-organization database rows or accept raw SQL from clients.

## Before you begin

- Confirm which backend service owns the authoritative data (for example, Billing owns financial reports for Invoice, and Time owns timesheet and project time reports).
- Decide the report's **grain** (what one row represents), **date field**, **currency mode**, **scope** (`organization` or `platform`), and plain-English **inclusion rule** covering drafts, voids, write-offs, and soft-deleted records.

{% callout type="caution" title="Platform-scope reports require grouped currency" %}
Every platform-scoped report must use grouped currency mode so numbers from distinct currencies are never summed together across organizations.
{% /callout %}

## Steps

{% steps variant="numbered" %}
{% step title="Define the report in the owning product SDK" scope="server" %}
Create the report definition under the owning package's reports subpath. The shared report definition helper validates keys, columns, groupings, and drilldowns at import time.

{% code language="ts" title="Example report definition" %}
```ts
import { defineReport } from '@876/core/reports/definition'

export const salesByCustomerReport = defineReport({
  key: 'sales-by-customer',
  version: 1,
  name: 'Sales by Customer',
  description: 'Net sales grouped by customer and currency.',
  category: 'sales',
  scopes: ['organization'],
  keywords: ['customers', 'revenue', 'invoices', 'credit notes'],
  grain: 'customer',
  period: {
    kind: 'range',
    dateField: 'document-date',
    default: 'this-month',
  },
  currencyMode: 'grouped',
  columns: [
    { key: 'customer-id', label: 'Customer ID', type: 'id', align: 'left', defaultVisible: false, sortable: false, groupable: false },
    { key: 'customer-name', label: 'Customer', type: 'string', align: 'left', defaultVisible: true, sortable: true, groupable: true },
    { key: 'currency', label: 'Currency', type: 'enum', align: 'left', defaultVisible: true, sortable: true, groupable: true },
    { key: 'net-sales', label: 'Net sales', type: 'money', align: 'right', defaultVisible: true, sortable: true, groupable: false },
    { key: 'document-count', label: 'Documents', type: 'number', align: 'right', defaultVisible: true, sortable: true, groupable: false },
  ],
  filters: [],
  defaultSort: [{ field: 'net-sales', direction: 'desc' }],
  groupings: ['customer-name', 'currency'],
  capabilities: {
    pin: true,
    customize: true,
    save: true,
    export: true,
    print: true,
    compare: false,
    group: false,
    chart: true,
  },
  drilldowns: ['customer-id'],
  inclusion:
    'Includes finalized invoices and paid sales receipts; issued credit notes reduce sales. Drafts, voids, and opening-balance invoices are excluded.',
})
```
{% /code %}

Use stable kebab-case keys (never rename a shipped key), set the period date field to the business date rather than record creation time, and list any optional product modules under module requirements.
{% /step %}

{% step title="Register the definition in the product registry" scope="server" %}
Add the report to the owning package's report registry and to the product's statistics manifest under its owning module so the service catalog and host UI discover it automatically.
{% /step %}

{% step title="Implement and register the executor in the owning service" scope="server" %}
Add one executor function in the owning backend service that accepts the resolved period boundaries, tenant scope, validated query, timezone, and generation timestamp, and returns a standard report result envelope with money amounts formatted as strings and timestamps in Unix seconds.

Register the executor key in the service's run dispatch map. Keep query validation, permission checks, and module availability checks in the service runner rather than duplicating them inside the executor.
{% /step %}

{% step title="Wire availability and saved-report persistence" scope="server" %}
Verify that catalog availability filtering hides the report completely whenever a required module is disabled for the organization. Store saved custom reports and pins inside the executing service's own tenant-scoped database (never in Core).
{% /step %}
{% /steps %}

## What happens next

- Every organization automatically sees the built-in report through the catalog endpoint without any database seeding.
- Users who customize columns or filters save a lightweight query specification referencing the report key and version; re-opening a saved report always re-runs against live authorized data.
- Synchronous CSV export (guarded by the product's `export` permission) and print views work immediately through the shared Reports Center UI.

## When something goes wrong

| Problem | Cause | Fix |
| --- | --- | --- |
| Import throws a validation error on startup | A grouping, default sort, or drilldown key does not match a declared column/filter, or a key is not kebab-case. | Check the report definition field names and ensure every grouping column is marked groupable. |
| Summary report totals do not equal the sum of detail rows | Summary and detail executors use separate SQL predicates or different date fields. | Share one query/calculation helper between summary and detail executors and enforce equality with a reconciliation test. |
| Report appears empty or errors when a module is disabled | Required modules were omitted from the report definition. | Declare the owning module keys in the report's module requirements so catalog availability hides the report cleanly. |
| Multi-currency totals sum incompatible currencies | Currency mode was set to `single` instead of `grouped`. | Switch to `grouped` currency mode and include a `currency` column unless an explicit conversion policy exists. |

## Test it

Add two test layers for every new report family:

1. **Golden fixtures:** Assert exact output rows for a normal period, an empty period, a period containing drafts/voids/soft-deleted rows (verifying `inclusion`), and a tenant with the required module turned off (verifying catalog hiding).
2. **Reconciliation tests:** For any summary + detail pair (such as AR Aging Summary and AR Aging Details), assert that the summary total equals the exact sum of the detail rows.

{% under-the-hood title="Under the hood" targetEntity="module:packages/core/reports" %}
Report contracts live in `packages/core/src/reports/` (`definition.ts`, `registry.ts`, `query.ts`, `result.ts`, `periods.ts`, `pins.ts`, `saved.ts`, `csv.ts`). Finance definitions live in `packages/billing/src/reports/` (`sales.ts`, `payments.ts`, `receivables.ts`, `expenses.ts`, `organizations.ts`) and execute in `apps/billing-api/src/modules/reporting/report-run.service.ts`.

{% source path="packages/core/src/reports/definition.ts" symbol="defineReport" role="owner" /%}
{% source path="packages/billing/src/reports/sales.ts" symbol="salesByCustomerReport" role="owner" /%}
{% source path="apps/billing-api/src/modules/reporting/report-run.service.ts" role="owner" /%}
{% decision id="ADR-029" summary="Shared reporting platform: code-defined catalog, service-local executors and saved specs" status="accepted" /%}
{% /under-the-hood %}
