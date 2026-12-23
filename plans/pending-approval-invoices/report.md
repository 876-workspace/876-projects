# Pending approval invoices in Projects

BILL-90, Brief 03b-projects-invoice-contract (worked from r1; 876 moved it to r2 during the run).
Result: completed. Nothing committed.

## Changes

- `PENDING_APPROVAL` added to the host contract, `InvoiceListParams`, `InvoiceDetail`,
  `InvoiceDetailSchema`, `CustomersBillingInvoiceStatus` and the contact portal labels
  ("Pending approval"). No other exhaustive `Record`, `switch` or tone map over invoice
  status was found.
- The contact portal hides pending invoices, as it hides drafts and void ones.
- The project client portal (`/portal/<project>/invoices`) **shows drafts today**: it lists
  every invoice that has billed time, whatever its status. Pending invoices match that and
  are shown, labelled "Pending approval". Other statuses still print as raw values.
- Optional fields added: `billingProjectId`, `opportunityId`, `locationId`, `discounts` and
  the exchange snapshot on invoices; `discounts`, `opportunityId` and the exchange snapshot
  on Sales Receipts. New files: `exchange-snapshot.ts` and `exchange-snapshot.schema.ts`.
- Invoice line `quantity` is now a decimal string in the host contract, `InvoiceLine` and
  `InvoiceDetailSchema`. It already existed as a required number, so its type changed and it
  stays required. The local billing provider now writes it as a string.
- Changeset: `@876/projects` minor.

## Totals, badges and actions checked

| Place | Result |
| --- | --- |
| Contact portal invoice list, total and amount due | Pending rows are filtered out |
| Contact portal status label | "Pending approval" |
| Project portal billed invoices | Shown like drafts; only billed hours and entry count, no money |
| `listBilledInvoices` | Passes the status through; no amount is summed |
| Amount a customer owes | Projects sums no invoice amounts |
| Overdue | Projects derives no invoice overdue state; report `overdue` fields are about work |
| Pay or other invoice actions | None read an invoice status |
| Invoice draft creation and finance panels | Read no invoice status |

## Checks

| Command | Exit | Result |
| --- | --- | --- |
| `sdk`: `npx vitest run src/host-contracts` | 0 | 7 passed |
| `sdk`: `npx vitest run -c vitest.shared.config.ts src/shared/billing` | 0 | 95 passed |
| `sdk`: `npx tsc --noEmit` | 0 | |
| `apps/api`: `pnpm generate` | 0 | Prisma client was missing in this worktree |
| `apps/api`: `npx vitest run --config vitest.config.ts src/modules/customers src/modules/finance src/modules/portal src/providers` | 1 | 552 passed, 2 failed, 3 skipped |
| `apps/api`: `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit` | 0 | The default heap ran out of memory (exit 134) |
| root: `npx vitest run src/features/customers src/features/portal` | 0 | 27 passed |
| root: `npx tsc --noEmit` | 0 | |
| `npx eslint` on changed files | 1 | One `no-explicit-any` in `contact-harness.ts`, on a line this work did not write |
| `npx prettier --check` on changed files | 1 | Four files were already unformatted at HEAD and were left so |

The two API failures are in `portal/__tests__/client-visibility.test.ts` (goal comments): its
repository mock has no `retrieveGoalByKey`. No file in this change is involved. It was not
run against a clean HEAD.

## Left

- The copies in the `876` repository (orchestrator).
- `docs.check` was not run: 876 refused it for the delegated credential.
- Local invoices stored before this change keep a numeric line quantity. Nothing in this
  repository validates them on read.
- The 876 MCP tools were not loaded in the session; the configured server was called over stdio.
