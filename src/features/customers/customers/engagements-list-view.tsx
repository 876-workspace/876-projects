import type { ReactNode } from 'react'
import { PageTitle } from '@/design-system/layout/page'
import type {
  CustomerProjectSummary,
  CustomerSummaryDto,
  EngagementDto,
} from '@876/projects/customers'
import {
  customerDetailHref,
  engagementDetailHref,
  engagementsListHref,
} from '../data/hrefs.js'
import {
  ENGAGEMENT_STATUSES,
  ENGAGEMENT_TYPES,
  formatEngagementStatus,
  formatEngagementType,
  formatUnixDay,
} from './constants.js'
import {
  CreateEngagementForm,
  CustomerSelectField,
  CustomersSubnav,
  EngagementStatusBadge,
  type FormAction,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from './shared.js'

export type EngagementsListViewProps = {
  engagements: readonly EngagementDto[]
  customers: readonly CustomerSummaryDto[]
  projects: readonly CustomerProjectSummary[]
  defaultOwnerUserId: string
  filters?: {
    q?: string
    status?: string
    type?: string
    billingCustomerId?: string
  }
  onCreateEngagement: FormAction
}

export function EngagementsListView({
  engagements,
  customers,
  projects,
  defaultOwnerUserId,
  filters = {},
  onCreateEngagement,
}: EngagementsListViewProps): ReactNode {
  const hasFilters = Boolean(
    filters.q || filters.status || filters.type || filters.billingCustomerId
  )

  return (
    <div className="space-y-6" data-testid="engagements-list-view">
      <CustomersSubnav active="engagements" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle>Engagements</PageTitle>
        <span className="text-muted-foreground text-xs">
          {engagements.length}{' '}
          {engagements.length === 1 ? 'engagement' : 'engagements'}
        </span>
      </div>

      <form
        method="get"
        action={engagementsListHref()}
        data-testid="engagements-filter-form"
        className="flex flex-wrap items-end gap-2"
      >
        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Search
          <input
            type="search"
            name="q"
            defaultValue={filters.q ?? ''}
            placeholder="Name or ENG number"
            className={INPUT_CLASS}
          />
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Status
          <select
            name="status"
            defaultValue={filters.status ?? ''}
            className={INPUT_CLASS}
          >
            <option value="">All statuses</option>
            {ENGAGEMENT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {formatEngagementStatus(status)}
              </option>
            ))}
          </select>
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Type
          <select
            name="type"
            defaultValue={filters.type ?? ''}
            className={INPUT_CLASS}
          >
            <option value="">All types</option>
            {ENGAGEMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {formatEngagementType(type)}
              </option>
            ))}
          </select>
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Customer
          <CustomerSelectField
            customers={customers}
            name="billingCustomerId"
            defaultValue={filters.billingCustomerId ?? ''}
          />
        </label>

        <button type="submit" className={PRIMARY_BUTTON_CLASS}>
          Filter
        </button>

        {hasFilters ? (
          <a href={engagementsListHref()} className={SECONDARY_BUTTON_CLASS}>
            Clear
          </a>
        ) : null}
      </form>

      {engagements.length === 0 ? (
        <p
          className="text-muted-foreground rounded border p-6 text-sm"
          data-testid="engagements-empty"
        >
          No engagements found.
        </p>
      ) : (
        <div className="overflow-x-auto rounded border">
          <table
            className="w-full text-left text-sm"
            data-testid="engagements-table"
          >
            <thead>
              <tr className="text-muted-foreground border-b text-xs">
                <th className="px-3 py-2 font-medium">Engagement</th>
                <th className="px-3 py-2 font-medium">Customer</th>
                <th className="px-3 py-2 font-medium">Type</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Target end</th>
                <th className="px-3 py-2 font-medium">Warranty</th>
                <th className="px-3 py-2 text-right font-medium">Projects</th>
              </tr>
            </thead>
            <tbody>
              {engagements.map((engagement) => (
                <tr key={engagement.id} className="border-b last:border-b-0">
                  <td className="px-3 py-2">
                    <a
                      href={engagementDetailHref(engagement.id)}
                      className="text-primary font-medium hover:underline"
                    >
                      {engagement.key} — {engagement.name}
                    </a>
                  </td>
                  <td className="px-3 py-2">
                    <a
                      href={customerDetailHref(engagement.billingCustomerId)}
                      className="text-primary hover:underline"
                    >
                      {engagement.customer?.name ??
                        engagement.billingCustomerId}
                    </a>
                  </td>
                  <td className="text-muted-foreground px-3 py-2 text-xs">
                    {formatEngagementType(engagement.type)}
                  </td>
                  <td className="px-3 py-2">
                    <EngagementStatusBadge status={engagement.status} />
                  </td>
                  <td className="text-muted-foreground px-3 py-2 text-xs">
                    {formatUnixDay(engagement.targetEndAt)}
                  </td>
                  <td className="text-muted-foreground px-3 py-2 text-xs">
                    {formatUnixDay(engagement.warrantyEndsAt)}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {engagement.projects.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <CreateEngagementForm
        action={onCreateEngagement}
        customers={customers}
        projects={projects}
        defaultOwnerUserId={defaultOwnerUserId}
      />
    </div>
  )
}
