import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'
import type { AiPlan, PlanPrice } from '@876/projects/contracts'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { formatDecimalPrice } from '@/ai/catalog/format'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { Skeleton } from '@/design-system/data/skeleton'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Badge } from '@/design-system/primitives/badge'
import { CatalogNav } from '../_components/catalog-nav'

export const metadata: Metadata = { title: 'AI plans' }

function formatPlanPrice(price: PlanPrice): string {
  const amount = formatDecimalPrice(price.amount, price.currency)
  const basis = price.basis === 'seat' ? '/seat' : ''
  const label = price.label ? ` (${price.label})` : ''
  return `${amount}${basis}/${price.period}${label}`
}

function formatPlanPrices(plan: AiPlan): string {
  if (plan.prices.length === 0) {
    return plan.kind === 'credits' || plan.kind === 'api'
      ? 'Pay-as-you-go'
      : '—'
  }
  return plan.prices.map(formatPlanPrice).join(' · ')
}

async function PlansListData({ orgId }: { orgId: string }) {
  const result = await projects.delivery.aiPlans.list(orgId)
  if (result.error) {
    return (
      <Callout tone="negative" role="alert" label="Plans unavailable">
        {result.error.message}
      </Callout>
    )
  }

  const plans = result.data.plans
  if (plans.length === 0) {
    return <p className="text-fg-muted text-small py-4">No plans recorded.</p>
  }

  return (
    <div className="min-w-0">
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-line text-fg-muted border-b text-xs font-medium">
              <th className="py-2 pr-4 font-medium">Plan</th>
              <th className="py-2 pr-4 font-medium">Provider</th>
              <th className="py-2 pr-4 font-medium">Price</th>
              <th className="py-2 pr-4 font-medium">Included families</th>
              <th className="py-2 text-right font-medium">Source</th>
            </tr>
          </thead>
          <tbody className="divide-divider divide-y">
            {plans.map((plan) => (
              <tr key={plan.id} className="align-top">
                <td className="py-2.5 pr-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-fg font-medium">{plan.name}</span>
                    <Badge
                      variant="pill"
                      tone={plan.shared ? 'neutral' : 'info'}
                    >
                      {plan.shared ? 'Shared' : 'Private'}
                    </Badge>
                    {plan.status !== 'active' ? (
                      <Badge variant="outline" tone="warning">
                        {plan.status}
                      </Badge>
                    ) : null}
                  </div>
                </td>
                <td className="py-2.5 pr-4 text-xs">
                  <Link
                    href={`/runs/ai-catalog/providers/${encodeURIComponent(plan.providerKey)}`}
                    className="text-fg inline-flex items-center gap-1.5 underline-offset-4 hover:underline"
                  >
                    <AiBrandIcon
                      iconKey={`providers/${plan.providerKey}`}
                      name={plan.providerKey}
                      size={14}
                    />
                    <span>{plan.providerKey}</span>
                  </Link>
                </td>
                <td className="text-fg py-2.5 pr-4 text-xs tabular-nums">
                  {formatPlanPrices(plan)}
                </td>
                <td className="py-2.5 pr-4 text-xs">
                  {plan.families.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {plan.families.map((family) => (
                        <Link
                          key={family.familyKey}
                          href={`/runs/ai-catalog/families/${encodeURIComponent(family.familyKey)}`}
                          className="border-line text-fg hover:bg-hover rounded-control border px-2 py-0.5 text-xs"
                        >
                          {family.familyName ?? family.familyKey}
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <span className="text-fg-muted">—</span>
                  )}
                </td>
                <td className="py-2.5 text-right text-xs">
                  {plan.sourceUrl ? (
                    <a
                      href={plan.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-accent-fg font-medium underline-offset-4 hover:underline"
                    >
                      Pricing page
                    </a>
                  ) : (
                    <span className="text-fg-muted">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-divider flex flex-col divide-y md:hidden">
        {plans.map((plan) => (
          <li key={plan.id} className="flex flex-col gap-2 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <AiBrandIcon
                iconKey={`providers/${plan.providerKey}`}
                name={plan.providerKey}
                size={16}
              />
              <span className="text-fg text-small font-medium">
                {plan.name}
              </span>
              <Badge variant="pill" tone={plan.shared ? 'neutral' : 'info'}>
                {plan.shared ? 'Shared' : 'Private'}
              </Badge>
            </div>
            <p className="text-fg tabular-nums">{formatPlanPrices(plan)}</p>
            {plan.families.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {plan.families.map((family) => (
                  <Link
                    key={family.familyKey}
                    href={`/runs/ai-catalog/families/${encodeURIComponent(family.familyKey)}`}
                    className="border-line text-fg-muted hover:text-fg rounded-control border px-2 py-0.5"
                  >
                    {family.familyName ?? family.familyKey}
                  </Link>
                ))}
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-2">
              <Link
                href={`/runs/ai-catalog/providers/${encodeURIComponent(plan.providerKey)}`}
                className="text-fg-muted hover:text-fg underline-offset-4 hover:underline"
              >
                {plan.providerKey}
              </Link>
              {plan.sourceUrl ? (
                <a
                  href={plan.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent-fg font-medium underline-offset-4 hover:underline"
                >
                  Pricing page
                </a>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default async function AiCatalogPlansPage() {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()

  return (
    <Page>
      <PageBack href="/runs" label="Runs" />
      <PageHeader>
        <PageTitle>AI catalogue</PageTitle>
      </PageHeader>
      <CatalogNav active="plans" />
      <Card>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-48" />}>
            <PlansListData orgId={orgId} />
          </Suspense>
        </CardContent>
      </Card>
    </Page>
  )
}
