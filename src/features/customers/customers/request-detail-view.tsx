import { recordDisplayName } from '@/lib/records/display-name'
import type { ReactNode } from 'react'
import { PageTitle } from '@/design-system/layout/page'
import type {
  ClientRequestDetailDto,
  CustomerProjectSummary,
  EngagementDto,
  ScopeBaselineDto,
  TriageContextResult,
} from '@876/projects/customers'
import {
  changeOrderDetailHref,
  customerDetailHref,
  engagementDetailHref,
  requestsInboxHref,
} from '../data/hrefs.js'
import {
  CLIENT_REQUEST_CLASSIFICATIONS,
  DECIDED_CLIENT_REQUEST_DISPOSITIONS,
  formatClientRequestClassification,
  formatClientRequestDisposition,
  formatClientRequestNumber,
  formatEngagementStatus,
  formatUnixDay,
  parseAiTriageAssessment,
} from './constants.js'
import { CustomersTabs } from './customers-tabs.js'
import {
  EngagementSelectField,
  type FormAction,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  ProjectSelectField,
  RequestDispositionBadge,
  SECONDARY_BUTTON_CLASS,
} from './shared.js'
import { GuardedForm } from '@/design-system/adaptive/form/guarded-form'

export type RequestDetailViewProps = {
  request: ClientRequestDetailDto
  triageContext?: TriageContextResult | null
  engagements: readonly EngagementDto[]
  projects: readonly CustomerProjectSummary[]
  engagementBaselines?: readonly ScopeBaselineDto[]
  onUpdateRequest: FormAction
  onRunTriage: FormAction
  onDecideDisposition: FormAction
  onCreateChangeOrder?: FormAction
}

function resolveDisplaySubject(
  request: ClientRequestDetailDto,
  triageContext?: TriageContextResult | null
): string {
  if (request.subject) return request.subject
  if (request.crmRequest?.subject) return request.crmRequest.subject
  if (triageContext?.context.request.subject) {
    return triageContext.context.request.subject
  }
  if (request.crmRequestId) return `CRM Request ${request.crmRequestId}`
  return request.id
}

export function RequestDetailView({
  request,
  triageContext = null,
  engagements,
  projects,
  engagementBaselines = [],
  onUpdateRequest,
  onRunTriage,
  onDecideDisposition,
  onCreateChangeOrder,
}: RequestDetailViewProps): ReactNode {
  const assessment = parseAiTriageAssessment(request.aiAssessment)
  const displaySubject = resolveDisplaySubject(request, triageContext)
  const isCrmLinked = request.crmRequestId !== null
  const notes = request.crmNotes ?? triageContext?.context.request.notes ?? []
  const crmThreadStatus = triageContext?.context.request.crmThreadStatus
  const crmUnavailableReason =
    triageContext?.context.request.crmUnavailableReason
  const agreementSummary = triageContext?.context.agreementSummary ?? null
  const warrantyWindow = triageContext?.context.warrantyWindow ?? null
  const latestBaseline = triageContext?.context.latestApprovedBaseline ?? null

  const defaultDisposition =
    request.disposition !== 'pending'
      ? request.disposition
      : assessment && assessment.recommendedDisposition !== 'pending'
        ? assessment.recommendedDisposition
        : 'in_scope'

  const defaultBaselineId =
    latestBaseline?.id ?? engagementBaselines[0]?.id ?? ''

  return (
    <div className="space-y-6" data-testid="request-detail-view">
      <CustomersTabs />

      <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-3">
        <div>
          <div className="text-muted-foreground text-xs">
            <a
              href={requestsInboxHref()}
              className="text-primary hover:underline"
            >
              Requests
            </a>{' '}
            /{' '}
            <a
              href={customerDetailHref(request.billingCustomerId)}
              className="text-primary hover:underline"
            >
              {recordDisplayName(
                request.billingCustomer?.name,
                'Customer unavailable',
                request.billingCustomerId
              )}
            </a>{' '}
            / {formatClientRequestNumber(request.number)}
          </div>
          <PageTitle className="mt-1">
            {formatClientRequestNumber(request.number)} — {displaySubject}
          </PageTitle>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="bg-muted inline-flex items-center rounded px-2 py-0.5 text-xs font-medium">
            {formatClientRequestClassification(request.classification)}
          </span>
          <RequestDispositionBadge disposition={request.disposition} />
          <span className="text-muted-foreground inline-flex items-center rounded border px-2 py-0.5 text-xs">
            {isCrmLinked ? `CRM: ${request.crmRequestId}` : 'Direct intake'}
          </span>
        </div>
      </div>

      <dl className="grid gap-3 rounded border p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <dt className="text-muted-foreground text-xs">Customer</dt>
          <dd className="font-medium">
            <a
              href={customerDetailHref(request.billingCustomerId)}
              className="text-primary hover:underline"
            >
              {recordDisplayName(
                request.billingCustomer?.name,
                'Customer unavailable',
                request.billingCustomerId
              )}
            </a>
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Engagement</dt>
          <dd className="font-medium">
            {request.engagementId ? (
              <a
                href={engagementDetailHref(request.engagementId)}
                className="text-primary hover:underline"
              >
                {agreementSummary
                  ? `${agreementSummary.engagementKey} — ${agreementSummary.engagementName}`
                  : request.engagementId}
              </a>
            ) : (
              'Unassigned'
            )}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Change Order</dt>
          <dd className="font-medium">
            {request.changeOrderId ? (
              <a
                href={changeOrderDetailHref(request.changeOrderId)}
                className="text-primary hover:underline"
              >
                {request.changeOrderId}
              </a>
            ) : (
              '—'
            )}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">Human decision</dt>
          <dd className="font-medium">
            {request.decidedByUserId
              ? `${request.decidedByUserId} (${formatUnixDay(request.decidedAt)})`
              : 'Awaiting human decision'}
          </dd>
        </div>
      </dl>

      <section
        className="space-y-3 rounded border p-4"
        aria-labelledby="request-content-heading"
        data-testid="request-content-section"
      >
        <h3 id="request-content-heading" className="text-base font-medium">
          {isCrmLinked ? 'Linked CRM request' : 'Request details'}
        </h3>

        {isCrmLinked ? (
          <div className="space-y-3 text-sm">
            <div className="text-muted-foreground flex flex-wrap items-center gap-3 text-xs">
              <span>CRM ID: {request.crmRequestId}</span>
              {request.crmRequest?.status ? (
                <span>CRM Status: {request.crmRequest.status}</span>
              ) : null}
              {request.crmRequest?.channel ? (
                <span>Channel: {request.crmRequest.channel}</span>
              ) : null}
              {crmThreadStatus ? <span>Thread: {crmThreadStatus}</span> : null}
            </div>
            {crmUnavailableReason ? (
              <p
                className="border-warn-line bg-warn-soft text-warn-fg rounded border p-2.5 text-xs"
                data-testid="crm-thread-unavailable"
              >
                CRM conversation unavailable ({crmUnavailableReason}). Triage
                and dispositions in Projects remain available.
              </p>
            ) : null}
            {notes.length > 0 ? (
              <ul className="space-y-2" data-testid="crm-notes-list">
                {notes.map((note) => (
                  <li key={note.id} className="rounded border p-3 text-xs">
                    <div className="text-muted-foreground mb-1 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {note.authorId} · {note.kind} ({note.visibility})
                      </span>
                      <span>
                        {note.internal ? 'Internal note' : 'External note'}
                      </span>
                    </div>
                    <p className="text-foreground text-sm whitespace-pre-wrap">
                      {note.body}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-xs">
                No CRM thread notes loaded.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-2 text-sm">
            <div className="font-medium">{request.subject ?? '—'}</div>
            <p className="text-muted-foreground whitespace-pre-wrap">
              {request.body ?? '—'}
            </p>
          </div>
        )}

        <GuardedForm
          action={onUpdateRequest}
          data-testid="update-request-form"
          className="mt-3 space-y-3 border-t pt-3"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Classification
              <select
                name="classification"
                defaultValue={request.classification}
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
                emptyOptionLabel="No engagement"
                defaultValue={request.engagementId ?? ''}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Project
              <ProjectSelectField
                projects={projects}
                name="projectId"
                emptyOptionLabel="No project"
                defaultValue={request.projectId ?? ''}
              />
            </label>
          </div>

          {!isCrmLinked ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Subject
                <input
                  type="text"
                  name="subject"
                  defaultValue={request.subject ?? ''}
                  className={INPUT_CLASS}
                />
              </label>
              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Body
                <textarea
                  name="body"
                  rows={2}
                  defaultValue={request.body ?? ''}
                  className={INPUT_CLASS}
                />
              </label>
            </div>
          ) : null}

          <button type="submit" className={SECONDARY_BUTTON_CLASS}>
            Update request metadata
          </button>
        </GuardedForm>
      </section>

      <section
        className="space-y-3 rounded border p-4"
        aria-labelledby="triage-context-heading"
        data-testid="request-triage-context-section"
      >
        <h3 id="triage-context-heading" className="text-base font-medium">
          Agreement, warranty &amp; baseline context
        </h3>

        {!triageContext || !request.engagementId ? (
          <p className="text-muted-foreground text-xs">
            Link an engagement to load its latest approved scope baseline,
            agreement notes, and warranty window.
          </p>
        ) : (
          <div className="grid gap-3 text-xs sm:grid-cols-3">
            <div className="rounded border p-3">
              <div className="text-foreground font-medium">Agreement</div>
              <div className="text-muted-foreground mt-1">
                {agreementSummary
                  ? `${agreementSummary.engagementKey} (${formatEngagementStatus(agreementSummary.engagementStatus)})`
                  : '—'}
              </div>
              {agreementSummary?.coverageNotes ? (
                <p className="text-muted-foreground mt-1">
                  {agreementSummary.coverageNotes}
                </p>
              ) : null}
            </div>

            <div className="rounded border p-3">
              <div className="text-foreground font-medium">Warranty window</div>
              <div className="text-muted-foreground mt-1">
                Ends: {formatUnixDay(warrantyWindow?.warrantyEndsAt)}
              </div>
              <div className="mt-1 font-medium">
                {warrantyWindow?.withinWarranty === true
                  ? 'Within warranty'
                  : warrantyWindow?.withinWarranty === false
                    ? 'Outside warranty'
                    : 'Not configured'}
              </div>
            </div>

            <div className="rounded border p-3">
              <div className="text-foreground font-medium">
                Latest approved baseline
              </div>
              {latestBaseline ? (
                <div className="text-muted-foreground mt-1 space-y-1">
                  <div>
                    v{latestBaseline.sequence} ·{' '}
                    {latestBaseline.snapshot.requirements.length} requirements
                  </div>
                  <div>
                    {latestBaseline.snapshot.exclusions.length} exclusions
                  </div>
                </div>
              ) : (
                <div className="text-muted-foreground mt-1">
                  No approved baseline yet
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section
          className="space-y-3 rounded border p-4"
          aria-labelledby="ai-triage-heading"
          data-testid="request-ai-triage-section"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 id="ai-triage-heading" className="text-base font-medium">
                AI triage assessment (draft recommendation)
              </h3>
              <p className="text-muted-foreground text-xs">
                AI recommends only. Running triage stores an advisory draft and
                never decides the request disposition.
              </p>
            </div>
            <form action={onRunTriage} data-testid="run-ai-triage-form">
              <button type="submit" className={SECONDARY_BUTTON_CLASS}>
                Run AI triage
              </button>
            </form>
          </div>

          {!assessment ? (
            <p
              className="text-muted-foreground rounded border border-dashed p-3 text-xs"
              data-testid="ai-assessment-empty"
            >
              No AI triage assessment generated yet.
            </p>
          ) : (
            <div
              className="bg-muted/20 space-y-2 rounded border p-3 text-sm"
              data-testid="ai-assessment-card"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium">Recommended disposition:</span>
                <RequestDispositionBadge
                  disposition={assessment.recommendedDisposition}
                />
                <span className="bg-muted rounded px-2 py-0.5">
                  Suggested class:{' '}
                  {formatClientRequestClassification(assessment.classification)}
                </span>
                <span className="bg-muted rounded px-2 py-0.5">
                  Confidence: {assessment.confidence}
                </span>
              </div>

              <p className="text-foreground text-xs">{assessment.reasoning}</p>

              {assessment.matchedRequirementIds.length > 0 ? (
                <div className="text-xs">
                  <span className="font-medium">Matched requirements:</span>{' '}
                  {assessment.matchedRequirementIds.join(', ')}
                </div>
              ) : null}

              {assessment.openQuestions.length > 0 ? (
                <div className="text-xs">
                  <div className="font-medium">Open questions:</div>
                  <ul className="text-muted-foreground mt-1 list-disc pl-4">
                    {assessment.openQuestions.map((question, idx) => (
                      <li key={idx}>{question}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          )}
        </section>

        <section
          className="space-y-3 rounded border p-4"
          aria-labelledby="human-disposition-heading"
          data-testid="request-disposition-section"
        >
          <div>
            <h3
              id="human-disposition-heading"
              className="text-base font-medium"
            >
              Human disposition decision
            </h3>
            <p className="text-muted-foreground text-xs">
              Only an authenticated human team member can record the final
              commercial disposition.
            </p>
          </div>

          <GuardedForm
            action={onDecideDisposition}
            data-testid="decide-disposition-form"
            className="space-y-3"
          >
            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Disposition
              <select
                name="disposition"
                required
                defaultValue={defaultDisposition}
                className={INPUT_CLASS}
              >
                {DECIDED_CLIENT_REQUEST_DISPOSITIONS.map((disposition) => (
                  <option key={disposition} value={disposition}>
                    {formatClientRequestDisposition(disposition)}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Engagement (optional)
              <EngagementSelectField
                engagements={engagements}
                name="engagementId"
                emptyOptionLabel="Keep current engagement"
                defaultValue={request.engagementId ?? ''}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Duplicate of request ID (required if Duplicate)
              <input
                type="text"
                name="duplicateOfId"
                defaultValue={request.duplicateOfId ?? ''}
                placeholder="crq_..."
                className={INPUT_CLASS}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Change Order ID (allowed only if Change order)
              <input
                type="text"
                name="changeOrderId"
                defaultValue={request.changeOrderId ?? ''}
                placeholder="co_..."
                className={INPUT_CLASS}
              />
            </label>

            <button type="submit" className={PRIMARY_BUTTON_CLASS}>
              Save human disposition
            </button>
          </GuardedForm>

          {request.changeOrderId ? (
            <div className="border-t pt-3">
              <a
                href={changeOrderDetailHref(request.changeOrderId)}
                data-testid="request-change-order-link"
                className="text-primary text-xs font-medium hover:underline"
              >
                Open linked Change Order ({request.changeOrderId}) →
              </a>
            </div>
          ) : request.engagementId && onCreateChangeOrder ? (
            <GuardedForm
              action={onCreateChangeOrder}
              data-testid="create-co-from-request-form"
              className="space-y-2 border-t pt-3"
            >
              <div className="text-xs font-medium">
                Create Change Order from this request
              </div>
              <input
                type="hidden"
                name="engagementId"
                value={request.engagementId}
              />
              <input type="hidden" name="clientRequestIds" value={request.id} />
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                  From baseline
                  {engagementBaselines.length > 0 ? (
                    <select
                      name="fromBaselineId"
                      required
                      defaultValue={defaultBaselineId}
                      className={INPUT_CLASS}
                    >
                      {engagementBaselines.map((baseline) => (
                        <option key={baseline.id} value={baseline.id}>
                          v{baseline.sequence} ({baseline.id.slice(0, 10)})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      name="fromBaselineId"
                      required
                      placeholder="Baseline ID"
                      className={INPUT_CLASS}
                    />
                  )}
                </label>

                <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                  Change order title
                  <input
                    type="text"
                    name="title"
                    required
                    defaultValue={displaySubject}
                    className={INPUT_CLASS}
                  />
                </label>
              </div>
              <button type="submit" className={SECONDARY_BUTTON_CLASS}>
                Create change order
              </button>
            </GuardedForm>
          ) : null}
        </section>
      </div>
    </div>
  )
}
