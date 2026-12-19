import type { ReactNode } from 'react'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { ViewHeading } from '@/design-system/data/view-heading'
import type { ViewPreference } from '@/lib/personalization/views'
import type {
  CustomerProjectSummary,
  CustomerSummaryDto,
  EngagementDto,
} from '@876/projects/customers'
import { engagementsListHref } from '../data/hrefs.js'
import {
  ENGAGEMENT_STATUS_VIEWS,
  ENGAGEMENT_TYPES,
  formatEngagementType,
} from './constants.js'
import { EngagementsListTable } from './engagements-list-table.js'
import {
  CreateEngagementForm,
  CustomerSelectField,
  CustomersSubnav,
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
  statusValue?: string
  explicitStatus?: string
  statusPreference?: ViewPreference
  filters?: {
    q?: string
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
  statusValue = 'active',
  explicitStatus,
  statusPreference,
  filters = {},
  onCreateEngagement,
}: EngagementsListViewProps): ReactNode {
  const hasFilters = Boolean(
    filters.q || filters.type || filters.billingCustomerId
  )
  const clearHref = explicitStatus
    ? `${engagementsListHref()}?status=${encodeURIComponent(explicitStatus)}`
    : engagementsListHref()

  return (
    <div className="space-y-6" data-testid="engagements-list-view">
      <CustomersSubnav active="engagements" />

      <PageHeader.Root>
        <PageHeader.Title>
          
          <ViewHeading
            titleDropdown
            label="Engagements"
            basePath={engagementsListHref()}
            resource="engagements.status"
            initialPreference={statusPreference}
            value={statusValue}
            views={ENGAGEMENT_STATUS_VIEWS}
          />
        
          <p className="sr-only">{`${engagements.length} ${engagements.length === 1 ? 'engagement' : 'engagements'}`}</p>
        </PageHeader.Title>
      </PageHeader.Root>

      <form
        method="get"
        action={engagementsListHref()}
        data-testid="engagements-filter-form"
        className="flex flex-wrap items-end gap-2"
      >
        {explicitStatus ? (
          <input type="hidden" name="status" value={explicitStatus} />
        ) : null}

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
          <a href={clearHref} className={SECONDARY_BUTTON_CLASS}>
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
        <EngagementsListTable engagements={engagements} />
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
