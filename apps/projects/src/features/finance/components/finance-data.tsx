import { BillingProjectionPanel } from '@876/projects-ui/finance/billing-projection-panel'
import { BudgetList } from '@876/projects-ui/finance/budget-list'
import { AppError } from '@876/ui/app-error'

import { getAuthSession } from '@/lib/auth/session'
import { canAccess, resolveAccessContext } from '@/lib/auth/access-context'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { createBillingSessionClient } from '@/lib/clients/billing'
import { projects } from '@/lib/clients/projects'
import type { ReportPeriod } from '@/types/reporting'
import { InvoiceDraftAction } from './invoice-draft-action'

export async function FinanceData({
  projectId,
  period,
}: {
  projectId: string
  period: ReportPeriod
}) {
  const { orgId, userId } = await requireProjectsContext()
  const decoded = decodeURIComponent(projectId)
  const session = await getAuthSession()
  const accessToken = session.user !== null ? (session.accessToken ?? undefined) : undefined
  const billing = createBillingSessionClient(orgId, accessToken)

  const [billingProjectsResult, budgetsResult, access] = await Promise.all([
    billing.projects.list(),
    projects.budgets.list(orgId, decoded),
    resolveAccessContext(userId, orgId),
  ])

  const loadError = billingProjectsResult.error ?? budgetsResult.error
  const linked = (billingProjectsResult.data?.data ?? []).find(
    (project) => project.projectsProjectId === decoded
  ) ?? null
  const profitability = linked
    ? await billing.projects.profitability(linked.id).then((result) =>
        result.error ? null : result.data
      )
    : null

  const canEdit = access.status === 'ok' && canAccess(access.context, 'projects.edit')
  const base = `/projects/${encodeURIComponent(projectId)}/finance`
  const currency = linked?.currency ?? 'USD'
  const invoiceHref = `${process.env.NEXT_PUBLIC_BILLING_URL ?? '/billing'}/invoices/new?project=${encodeURIComponent(linked?.id ?? decoded)}&from=${period.from}&to=${period.to}`
  const booksHref = `${process.env.NEXT_PUBLIC_BILLING_URL ?? '/billing'}/projects/${encodeURIComponent(linked?.id ?? decoded)}`

  return (
    <div className="space-y-4">
      {loadError ? (
        <AppError title="Some finance data could not be loaded" error={loadError} variant="banner" />
      ) : null}
      <BillingProjectionPanel
        project={linked}
        profitability={profitability}
        invoiceHref={invoiceHref}
        booksHref={booksHref}
      />
      <InvoiceDraftAction
        projectId={decoded}
        from={period.from}
        to={period.to}
        canInvoice={canEdit && linked !== null && linked.billingBasis !== 'non-billable'}
        unpricedMinutes={null}
        invoiceHref={invoiceHref}
        booksHref={booksHref}
      />
      <BudgetList
        budgets={budgetsResult.data?.data ?? []}
        currency={currency}
        newHref={`${base}/budgets/new`}
        editBaseHref={`${base}/budgets`}
        canEdit={canEdit}
      />
      <p className="text-muted-foreground text-xs">
        Hour budgets stay in Projects. Money, rates, and invoices live in Billing.
      </p>
    </div>
  )
}
