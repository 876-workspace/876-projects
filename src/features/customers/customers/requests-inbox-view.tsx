import { recordDisplayName } from '@/lib/records/display-name'
import type { ReactNode } from 'react'
import { PageTitle } from '@/design-system/layout/page'
import type {
  ClientRequestDto,
  CustomerProjectSummary,
  CustomerSummaryDto,
  EngagementDto,
} from '@876/projects/customers'
import {
  changeOrderDetailHref,
  customerDetailHref,
  engagementDetailHref,
  requestDetailHref,
  requestsInboxHref,
} from '../data/hrefs.js'
import {
  CLIENT_REQUEST_CLASSIFICATIONS,
  CLIENT_REQUEST_DISPOSITIONS,
  formatClientRequestClassification,
  formatClientRequestDisposition,
  formatClientRequestNumber,
  formatUnixDay,
  parseAiTriageAssessment,
} from './constants.js'
import {
  CustomerSelectField,
  CustomersSubnav,
  EngagementSelectField,
  type FormAction,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  ProjectSelectField,
  RequestDispositionBadge,
  SECONDARY_BUTTON_CLASS,
} from './shared.js'

export type RequestsInboxViewProps = {
  requests: readonly ClientRequestDto[]
  customers: readonly CustomerSummaryDto[]
  engagements: readonly EngagementDto[]
  projects: readonly CustomerProjectSummary[]
  filters?: {
    disposition?: string
    classification?: string
    engagementId?: string
    billingCustomerId?: string
  }
  onCreateDirectRequest: FormAction
  onIntakeCrmRequest: FormAction
}

function requestTitle(req: ClientRequestDto): string {
  if (req.subject) return req.subject
  if (req.crmRequest?.subject) return req.crmRequest.subject
  if (req.crmRequestId) return `CRM Request ${req.crmRequestId}`
  return req.id
}

export function RequestsInboxView({
  requests,
  customers,
  engagements,
  projects,
  filters = {},
  onCreateDirectRequest,
  onIntakeCrmRequest,
}: RequestsInboxViewProps): ReactNode {
  const hasFilters = Boolean(
    filters.disposition ||
    filters.classification ||
    filters.engagementId ||
    filters.billingCustomerId
  )
  const engagementById = new Map(engagements.map((e) => [e.id, e]))

  return (
    <div className="space-y-6" data-testid="requests-inbox-view">
      <CustomersSubnav active="requests" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <PageTitle>Client Requests</PageTitle>
          <p className="text-muted-foreground text-xs">
            Triage inbound client asks directly or from linked CRM requests. AI
            advises; humans decide dispositions.
          </p>
        </div>
        <span className="text-muted-foreground text-xs">
          {requests.length} {requests.length === 1 ? 'request' : 'requests'}
        </span>
      </div>

      <form
        method="get"
        action={requestsInboxHref()}
        data-testid="requests-filter-form"
        className="flex flex-wrap items-end gap-2"
      >
        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Disposition
          <select
            name="disposition"
            defaultValue={filters.disposition ?? ''}
            className={INPUT_CLASS}
          >
            <option value="">All dispositions</option>
            {CLIENT_REQUEST_DISPOSITIONS.map((disposition) => (
              <option key={disposition} value={disposition}>
                {formatClientRequestDisposition(disposition)}
              </option>
            ))}
          </select>
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Classification
          <select
            name="classification"
            defaultValue={filters.classification ?? ''}
            className={INPUT_CLASS}
          >
            <option value="">All classifications</option>
            {CLIENT_REQUEST_CLASSIFICATIONS.map((classification) => (
              <option key={classification} value={classification}>
                {formatClientRequestClassification(classification)}
              </option>
            ))}
          </select>
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Engagement
          <EngagementSelectField
            engagements={engagements}
            name="engagementId"
            emptyOptionLabel="All engagements"
            defaultValue={filters.engagementId ?? ''}
          />
        </label>

        <label className="text-muted-foreground flex flex-col gap-1 text-xs">
          Customer
          <CustomerSelectField
            customers={customers}
            name="billingCustomerId"
            emptyOptionLabel="All customers"
            defaultValue={filters.billingCustomerId ?? ''}
          />
        </label>

        <button type="submit" className={PRIMARY_BUTTON_CLASS}>
          Filter
        </button>

        {hasFilters ? (
          <a href={requestsInboxHref()} className={SECONDARY_BUTTON_CLASS}>
            Clear
          </a>
        ) : null}
      </form>

      {requests.length === 0 ? (
        <p
          className="text-muted-foreground rounded border p-6 text-sm"
          data-testid="requests-empty"
        >
          No client requests found.
        </p>
      ) : (
        <div className="overflow-x-auto rounded border">
          <table
            className="w-full text-left text-sm"
            data-testid="requests-table"
          >
            <thead>
              <tr className="text-muted-foreground border-b text-xs">
                <th className="px-3 py-2 font-medium">Request</th>
                <th className="px-3 py-2 font-medium">Customer</th>
                <th className="px-3 py-2 font-medium">Classification</th>
                <th className="px-3 py-2 font-medium">Disposition</th>
                <th className="px-3 py-2 font-medium">Engagement / CO</th>
                <th className="px-3 py-2 font-medium">AI draft</th>
                <th className="px-3 py-2 font-medium">Created</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((req) => {
                const assessment = parseAiTriageAssessment(req.aiAssessment)
                const engagement = req.engagementId
                  ? engagementById.get(req.engagementId)
                  : undefined
                return (
                  <tr key={req.id} className="border-b last:border-b-0">
                    <td className="px-3 py-2">
                      <a
                        href={requestDetailHref(req.id)}
                        className="text-primary font-medium hover:underline"
                      >
                        {formatClientRequestNumber(req.number)} —{' '}
                        {requestTitle(req)}
                      </a>
                      <div className="text-muted-foreground text-xs">
                        {req.crmRequestId
                          ? `CRM ${req.crmRequestId}`
                          : 'Direct intake'}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <a
                        href={customerDetailHref(req.billingCustomerId)}
                        className="text-primary hover:underline"
                      >
                        {recordDisplayName(req.billingCustomer?.name, 'Customer unavailable', req.billingCustomerId)}
                      </a>
                    </td>
                    <td className="text-muted-foreground px-3 py-2 text-xs">
                      {formatClientRequestClassification(req.classification)}
                    </td>
                    <td className="px-3 py-2">
                      <RequestDispositionBadge disposition={req.disposition} />
                    </td>
                    <td className="px-3 py-2 text-xs">
                      {req.engagementId ? (
                        <div>
                          <a
                            href={engagementDetailHref(req.engagementId)}
                            className="text-primary hover:underline"
                          >
                            {engagement
                              ? `${engagement.key} — ${engagement.name}`
                              : req.engagementId}
                          </a>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">
                          Unassigned
                        </span>
                      )}
                      {req.changeOrderId ? (
                        <div>
                          <a
                            href={changeOrderDetailHref(req.changeOrderId)}
                            className="text-primary hover:underline"
                          >
                            CO: {req.changeOrderId}
                          </a>
                        </div>
                      ) : null}
                    </td>
                    <td className="text-muted-foreground px-3 py-2 text-xs">
                      {assessment ? (
                        <span>
                          {formatClientRequestDisposition(
                            assessment.recommendedDisposition
                          )}{' '}
                          ({assessment.confidence})
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="text-muted-foreground px-3 py-2 text-xs">
                      {formatUnixDay(req.createdAt)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <div id="intake" className="grid gap-6 lg:grid-cols-2">
        <form
          action={onCreateDirectRequest}
          data-testid="create-direct-request-form"
          className="space-y-3 rounded border p-4"
        >
          <div>
            <h3 className="text-sm font-medium">Log direct request</h3>
            <p className="text-muted-foreground text-xs">
              Record a request directly in Projects without requiring CRM.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Customer
              <CustomerSelectField
                customers={customers}
                name="billingCustomerId"
                required
                defaultValue={filters.billingCustomerId ?? ''}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Classification
              <select
                name="classification"
                defaultValue="inquiry"
                className={INPUT_CLASS}
              >
                {CLIENT_REQUEST_CLASSIFICATIONS.map((classification) => (
                  <option key={classification} value={classification}>
                    {formatClientRequestClassification(classification)}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Engagement
              <EngagementSelectField
                engagements={engagements}
                name="engagementId"
                emptyOptionLabel="No engagement (optional)"
                defaultValue={filters.engagementId ?? ''}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Project
              <ProjectSelectField
                projects={projects}
                name="projectId"
                emptyOptionLabel="No project (optional)"
              />
            </label>
          </div>

          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Subject
            <input
              type="text"
              name="subject"
              required
              placeholder="Short summary of the client request"
              className={INPUT_CLASS}
            />
          </label>

          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Details
            <textarea
              name="body"
              required
              rows={3}
              placeholder="Full request description or notes"
              className={INPUT_CLASS}
            />
          </label>

          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Requester contact ID
            <input
              type="text"
              name="requesterContactId"
              placeholder="Optional Billing contact ID"
              className={INPUT_CLASS}
            />
          </label>

          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            Log direct request
          </button>
        </form>

        <form
          action={onIntakeCrmRequest}
          data-testid="intake-crm-request-form"
          className="space-y-3 rounded border p-4"
        >
          <div>
            <h3 className="text-sm font-medium">
              Import CRM request (optional)
            </h3>
            <p className="text-muted-foreground text-xs">
              Link an existing CRM Request ID. Conversation text stays in CRM
              and is not duplicated.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              CRM request ID
              <input
                type="text"
                name="crmRequestId"
                required
                placeholder="crm_req_..."
                className={INPUT_CLASS}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Classification
              <select
                name="classification"
                defaultValue="inquiry"
                className={INPUT_CLASS}
              >
                {CLIENT_REQUEST_CLASSIFICATIONS.map((classification) => (
                  <option key={classification} value={classification}>
                    {formatClientRequestClassification(classification)}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Customer (optional override)
              <CustomerSelectField
                customers={customers}
                name="billingCustomerId"
                emptyOptionLabel="Resolve from CRM"
                defaultValue={filters.billingCustomerId ?? ''}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Engagement
              <EngagementSelectField
                engagements={engagements}
                name="engagementId"
                emptyOptionLabel="No engagement (optional)"
                defaultValue={filters.engagementId ?? ''}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs sm:col-span-2">
              Project
              <ProjectSelectField
                projects={projects}
                name="projectId"
                emptyOptionLabel="No project (optional)"
              />
            </label>
          </div>

          <button type="submit" className={SECONDARY_BUTTON_CLASS}>
            Import CRM request
          </button>
        </form>
      </div>
    </div>
  )
}
