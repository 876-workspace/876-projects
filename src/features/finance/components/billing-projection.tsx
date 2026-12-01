import type {
  BillingProject,
  BillingProjectProfitability,
} from '@876/projects/shared/billing/types/index'
import { Card, CardContent } from '@/design-system/data/card'

export type BillingProjectionProps = {
  project: BillingProject | null
  profitability?: BillingProjectProfitability | null
}

function formatMinor(value: string | null, currency: string): string {
  if (value === null) return '—'
  return `${currency} ${(Number(value) / 100).toFixed(2)}`
}

export function BillingProjection({
  project,
  profitability = null,
}: BillingProjectionProps) {
  if (!project)
    return (
      <section
        aria-label="Billing projection"
        className="border-line min-w-0 border-b pb-5"
      >
        <h3 className="text-fg text-small font-medium">Billing projection</h3>
        <p className="text-fg-muted text-small mt-1">
          No Billing project is linked to this Projects project yet.
        </p>
      </section>
    )

  return (
    <Card>
      <CardContent>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-fg text-small font-medium">Billing projection</h3>
          <span className="text-fg-muted text-caption">
            {project.billingBasis}
          </span>
        </div>
        <dl className="text-small mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-fg-muted text-caption">Billing project</dt>
            <dd className="text-fg mt-0.5 font-medium">{project.name}</dd>
          </div>
          <div>
            <dt className="text-fg-muted text-caption">Currency</dt>
            <dd className="text-fg mt-0.5">{project.currency}</dd>
          </div>
          <div>
            <dt className="text-fg-muted text-caption">Status</dt>
            <dd className="text-fg mt-0.5">{project.status}</dd>
          </div>
          <div>
            <dt className="text-fg-muted text-caption">Revenue</dt>
            <dd className="text-fg mt-0.5 tabular-nums">
              {profitability
                ? formatMinor(profitability.revenueMinor, project.currency)
                : '—'}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  )
}
