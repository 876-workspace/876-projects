import { getAuthSession } from '@/lib/auth/session'
import { canAccess, resolveAccessContext } from '@/lib/auth/access-context'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { createBillingSessionClient } from '@/lib/clients/billing'
import { projects } from '@/lib/clients/projects'
import type { ReportPeriod } from '@/types/reporting'
import { BillingProjection } from './billing-projection.js'
import { BudgetList } from './budget-list.js'
import {
  InvoiceDraftAction,
  LocalInvoiceDraftAction,
} from './invoice-draft-action.js'
import { Callout } from '@/design-system/data/callout'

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
  const accessToken =
    session.user !== null ? (session.accessToken ?? undefined) : undefined
  const billing = createBillingSessionClient(orgId, accessToken)

  const [capabilitiesResult, budgetsResult, access] = await Promise.all([
    billing.capabilities(),
    projects.budgets.list(orgId, decoded),
    resolveAccessContext(userId, orgId),
  ])

  const capabilities = capabilitiesResult.data
  const billingProjectsResult = capabilities?.projections
    ? await billing.projects.list()
    : null
  const loadError =
    capabilitiesResult.error ??
    billingProjectsResult?.error ??
    budgetsResult.error
  const linked =
    (billingProjectsResult?.data?.data ?? []).find(
      (project) => project.projectsProjectId === decoded
    ) ?? null
  const profitability = linked
    ? await billing.projects
        .profitability(linked.id)
        .then((result) => (result.error ? null : result.data))
    : null

  const canEdit =
    access.status === 'ok' && canAccess(access.context, 'projects.edit')
  const base = `/projects/${encodeURIComponent(projectId)}/finance`
  const currency = linked?.currency ?? 'USD'
  const billingUrl = capabilities?.externalBilling
    ? process.env.NEXT_PUBLIC_BILLING_URL?.trim().replace(/\/+$/, '')
    : undefined
  const billingProjectId = encodeURIComponent(linked?.id ?? decoded)

  return (
    <div className="flex flex-col gap-4">
      {loadError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some finance data could not be loaded"
        >
          {loadError.message}
        </Callout>
      ) : null}
      {capabilities?.projections ? (
        <BillingProjection project={linked} profitability={profitability} />
      ) : capabilities ? (
        <Callout tone="negative" role="alert">
          Billing projections are unavailable on this installation
        </Callout>
      ) : null}
      {billingUrl ? (
        <InvoiceDraftAction
          canInvoice={
            canEdit && linked !== null && linked.billingBasis !== 'non-billable'
          }
          invoiceHref={`${billingUrl}/invoices/new?project=${billingProjectId}&from=${period.from}&to=${period.to}`}
          booksHref={`${billingUrl}/projects/${billingProjectId}`}
        />
      ) : null}
      {capabilities?.projectInvoiceDrafts && canEdit ? (
        <LocalInvoiceDraftAction
          key={`${decoded}:${period.from}:${period.to}`}
          projectId={decoded}
          from={period.from}
          to={period.to}
          setupHref={`${base}/billing/edit`}
          newRateHref={`${base}/rates/new`}
        />
      ) : null}
      <BudgetList
        budgets={budgetsResult.data?.data ?? []}
        currency={currency}
        newHref={`${base}/budgets/new`}
        editBaseHref={`${base}/budgets`}
        canEdit={canEdit}
      />
    </div>
  )
}
