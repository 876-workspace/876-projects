import type { BillingProject, BillingProjectProfitability } from '@876/projects/shared/billing/types/index'

export type BillingProjectionPanelProps = {
  project: BillingProject | null
  profitability?: BillingProjectProfitability | null
  invoiceHref: string
  booksHref: string
}

function formatMinor(value: string | null, currency: string): string {
  if (value === null) return '—'
  return `${currency} ${(Number(value) / 100).toFixed(2)}`
}

export function BillingProjectionPanel({
  project,
  profitability = null,
  invoiceHref,
  booksHref,
}: BillingProjectionPanelProps) {
  if (!project)
    return (
      <div className="876-card space-y-3 p-5">
        <h3 className="text-sm font-semibold">Billing projection</h3>
        <p className="text-muted-foreground text-sm">
          No Billing project is linked to this Projects project yet. Link one in
          Billing to see money, rates, and invoice state here.
        </p>
        <div className="flex gap-2">
          <a href={invoiceHref} className="text-info text-sm font-medium hover:underline">
            Open Invoice
          </a>
          <a href={booksHref} className="text-info text-sm font-medium hover:underline">
            Open Books
          </a>
        </div>
      </div>
    )

  return (
    <div className="876-card space-y-3 p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">Billing projection</h3>
        <span className="text-muted-foreground text-xs">{project.billingBasis}</span>
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground text-xs">Billing project</dt>
          <dd className="mt-0.5 font-medium">{project.name}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Currency</dt>
          <dd className="mt-0.5">{project.currency}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Status</dt>
          <dd className="mt-0.5">{project.status}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Revenue</dt>
          <dd className="mt-0.5 tabular-nums">
            {profitability ? formatMinor(profitability.revenueMinor, project.currency) : '—'}
          </dd>
        </div>
      </dl>
      <p className="text-muted-foreground text-sm">
        Money lives in Billing now. Hour budgets stay in Projects below.
      </p>
      <div className="flex gap-2">
        <a href={invoiceHref} className="text-info text-sm font-medium hover:underline">
          Create invoice in Invoice
        </a>
        <a href={booksHref} className="text-info text-sm font-medium hover:underline">
          Open in Books
        </a>
      </div>
    </div>
  )
}
