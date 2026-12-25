import { recordDisplayName } from '@/lib/records/display-name'
import type { ReactNode } from 'react'
import { PageTitle } from '@/design-system/layout/page'
import type {
  ApprovalDto,
  ChangeOrderDto,
  ClientRequestDto,
  CustomerProjectSummary,
  EngagementDto,
  ScopeBaselineDto,
} from '@876/projects/customers'
import {
  approvalsCentreHref,
  changeOrderDetailHref,
  customerDetailHref,
  engagementsListHref,
  projectClientHref,
  requestDetailHref,
  requestsInboxHref,
} from '../data/hrefs.js'
import {
  APPROVAL_KINDS,
  BILLING_BASES,
  ENGAGEMENT_LIFECYCLE_STAGES,
  ENGAGEMENT_PROJECT_ROLES,
  ENGAGEMENT_TYPES,
  formatApprovalKind,
  formatBillingBasis,
  formatClientRequestClassification,
  formatClientRequestNumber,
  formatEngagementProjectRole,
  formatEngagementStatus,
  formatEngagementType,
  formatInputDate,
  formatUnixDay,
  getAllowedTransitions,
  parseAiTriageAssessment,
} from './constants.js'
import { CustomersTabs } from './customers-tabs.js'
import {
  ApprovalDecisionBadge,
  ChangeOrderStatusBadge,
  DESTRUCTIVE_BUTTON_CLASS,
  EngagementStatusBadge,
  type FormAction,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  ProjectSelectField,
  RequestDispositionBadge,
  SECONDARY_BUTTON_CLASS,
} from './shared.js'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { GuardedForm } from '@/design-system/adaptive/form/guarded-form'

export type EngagementDetailViewProps = {
  engagement: EngagementDto
  projects: readonly CustomerProjectSummary[]
  baselines?: readonly ScopeBaselineDto[]
  changeOrders?: readonly ChangeOrderDto[]
  requests?: readonly ClientRequestDto[]
  approvals?: readonly ApprovalDto[]
  deliverablesContent?: ReactNode
  onTransition: FormAction
  onUpdate: FormAction
  onLinkProject: FormAction
  onUnlinkProject: FormAction
  onCreateBaseline?: FormAction
  onRequestBaselineApproval?: FormAction
  onCreateChangeOrder?: FormAction
}

export function EngagementDetailView({
  engagement,
  projects,
  baselines = [],
  changeOrders = [],
  requests = [],
  approvals = [],
  deliverablesContent,
  onTransition,
  onUpdate,
  onLinkProject,
  onUnlinkProject,
  onCreateBaseline,
  onRequestBaselineApproval,
  onCreateChangeOrder,
}: EngagementDetailViewProps): ReactNode {
  const allowedTransitions = getAllowedTransitions(engagement.status)
  const currentStageIndex = (
    ENGAGEMENT_LIFECYCLE_STAGES as readonly string[]
  ).indexOf(engagement.status)
  const linkedProjectIds = new Set(engagement.projects.map((p) => p.projectId))
  const unlinkedProjects = projects.filter((p) => !linkedProjectIds.has(p.id))

  return (
    <div className="space-y-6" data-testid="engagement-detail-view">
      <CustomersTabs />

      {deliverablesContent}

      <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-3">
        <div>
          <div className="text-muted-foreground text-xs">
            <a
              href={engagementsListHref()}
              className="text-primary hover:underline"
            >
              Engagements
            </a>{' '}
            /{' '}
            <a
              href={customerDetailHref(engagement.billingCustomerId)}
              className="text-primary hover:underline"
            >
              {recordDisplayName(
                engagement.customer?.name,
                'Customer unavailable',
                engagement.billingCustomerId
              )}
            </a>{' '}
            / {engagement.key}
          </div>
          <PageTitle className="mt-1">
            {engagement.key} — {engagement.name}
          </PageTitle>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="bg-muted inline-flex items-center rounded px-2 py-0.5 text-xs font-medium">
            {formatEngagementType(engagement.type)}
          </span>
          <EngagementStatusBadge status={engagement.status} />
          {engagement.billingProjectId ? (
            <span className="text-muted-foreground inline-flex items-center rounded border px-2 py-0.5 text-xs">
              Billing: {engagement.billingProjectId}
            </span>
          ) : null}
        </div>
      </div>

      <section
        className="space-y-2 rounded border p-4"
        aria-labelledby="lifecycle-heading"
        data-testid="engagement-lifecycle-stages"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="lifecycle-heading" className="text-sm font-medium">
            Lifecycle stage
          </h3>
          {engagement.status === 'on_hold' ||
          engagement.status === 'cancelled' ? (
            <EngagementStatusBadge status={engagement.status} />
          ) : null}
        </div>
        <ol className="flex flex-wrap items-center gap-1.5 text-xs">
          {ENGAGEMENT_LIFECYCLE_STAGES.map((stage, index) => {
            const isCurrent = engagement.status === stage
            const isPassed = currentStageIndex >= 0 && index < currentStageIndex
            const badgeClass = isCurrent
              ? 'border-primary bg-primary text-primary-foreground font-medium'
              : isPassed
                ? 'border-blue-line bg-data-soft text-data-fg '
                : 'border-border text-muted-foreground'

            return (
              <li
                key={stage}
                aria-current={isCurrent ? 'step' : undefined}
                className={`rounded border px-2.5 py-1 ${badgeClass}`}
              >
                {formatEngagementStatus(stage)}
              </li>
            )
          })}
        </ol>
      </section>

      <section className="space-y-3" aria-labelledby="transition-heading">
        <h3 id="transition-heading" className="text-base font-medium">
          Status transition
        </h3>

        {allowedTransitions.length === 0 ? (
          <p
            className="text-muted-foreground rounded border p-3 text-sm"
            data-testid="engagement-terminal-status"
          >
            This engagement is in a terminal state (
            {formatEngagementStatus(engagement.status)}) and cannot transition
            further.
          </p>
        ) : (
          <GuardedForm
            action={onTransition}
            data-testid="transition-engagement-form"
            className="flex flex-wrap items-end gap-2 rounded border p-3"
          >
            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Next status
              <select
                name="status"
                required
                defaultValue={allowedTransitions[0]}
                className={INPUT_CLASS}
              >
                {allowedTransitions.map((nextStatus) => (
                  <option key={nextStatus} value={nextStatus}>
                    {formatEngagementStatus(nextStatus)}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Billing basis
              <select
                name="billingBasis"
                defaultValue=""
                className={INPUT_CLASS}
              >
                <option value="">Keep / default</option>
                {BILLING_BASES.map((basis) => (
                  <option key={basis} value={basis}>
                    {formatBillingBasis(basis)}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Currency
              <input
                type="text"
                name="currency"
                maxLength={3}
                placeholder="USD"
                className={INPUT_CLASS}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Billing project ID
              <input
                type="text"
                name="billingProjectId"
                defaultValue={engagement.billingProjectId ?? ''}
                placeholder="Auto-provisioned on proposed+"
                className={INPUT_CLASS}
              />
            </label>

            <button type="submit" className={PRIMARY_BUTTON_CLASS}>
              Transition status
            </button>
          </GuardedForm>
        )}
      </section>

      <section
        className="space-y-3"
        aria-labelledby="engagement-projects-heading"
      >
        <h3 id="engagement-projects-heading" className="text-base font-medium">
          Linked projects ({engagement.projects.length})
        </h3>

        {engagement.projects.length === 0 ? (
          <p
            className="text-muted-foreground text-sm"
            data-testid="engagement-projects-empty"
          >
            No projects linked to this engagement yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded border">
            <Table data-testid="engagement-projects-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Project</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Linked</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {engagement.projects.map((link) => (
                  <TableRow key={link.projectId}>
                    <TableCell className="whitespace-normal">
                      <a
                        href={projectClientHref(link.projectId)}
                        className="text-primary font-medium hover:underline"
                      >
                        {link.project
                          ? `${link.project.key} — ${link.project.name}`
                          : link.projectId}
                      </a>
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <span className="bg-muted inline-flex items-center rounded px-2 py-0.5 text-xs font-medium">
                        {formatEngagementProjectRole(link.role)}
                      </span>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs whitespace-normal">
                      {formatUnixDay(link.createdAt)}
                    </TableCell>
                    <TableCell className="text-right whitespace-normal">
                      <form
                        action={onUnlinkProject}
                        data-testid={`unlink-engagement-project-form-${link.projectId}`}
                      >
                        <input
                          type="hidden"
                          name="projectId"
                          value={link.projectId}
                        />
                        <button
                          type="submit"
                          className={DESTRUCTIVE_BUTTON_CLASS}
                        >
                          Unlink
                        </button>
                      </form>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <GuardedForm
          action={onLinkProject}
          data-testid="link-engagement-project-form"
          className="flex flex-wrap items-end gap-2 rounded border p-3"
        >
          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Project
            <ProjectSelectField
              projects={unlinkedProjects}
              excluded={[...linkedProjectIds]}
              name="projectId"
              required
            />
          </label>

          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Role
            <select
              name="role"
              defaultValue={
                engagement.projects.length === 0 ? 'primary' : 'affected'
              }
              className={INPUT_CLASS}
            >
              {ENGAGEMENT_PROJECT_ROLES.map((role) => (
                <option key={role} value={role}>
                  {formatEngagementProjectRole(role)}
                </option>
              ))}
            </select>
          </label>

          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            Link project
          </button>
        </GuardedForm>
      </section>

      <section
        className="space-y-3"
        aria-labelledby="engagement-details-heading"
      >
        <h3 id="engagement-details-heading" className="text-base font-medium">
          Engagement details
        </h3>

        <GuardedForm
          action={onUpdate}
          data-testid="edit-engagement-form"
          className="space-y-3 rounded border p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Name
              <input
                type="text"
                name="name"
                required
                defaultValue={engagement.name}
                className={INPUT_CLASS}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Type
              <select
                name="type"
                defaultValue={engagement.type}
                className={INPUT_CLASS}
              >
                {ENGAGEMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {formatEngagementType(type)}
                  </option>
                ))}
              </select>
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Owner user ID
              <input
                type="text"
                name="ownerUserId"
                required
                defaultValue={engagement.ownerUserId}
                className={INPUT_CLASS}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Primary contact ID
              <input
                type="text"
                name="primaryContactId"
                defaultValue={engagement.primaryContactId ?? ''}
                className={INPUT_CLASS}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Billing project ID
              <input
                type="text"
                name="billingProjectId"
                defaultValue={engagement.billingProjectId ?? ''}
                className={INPUT_CLASS}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Start date
              <input
                type="date"
                name="startsAt"
                defaultValue={formatInputDate(engagement.startsAt)}
                className={INPUT_CLASS}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Target end date
              <input
                type="date"
                name="targetEndAt"
                defaultValue={formatInputDate(engagement.targetEndAt)}
                className={INPUT_CLASS}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Completed date
              <input
                type="date"
                name="completedAt"
                defaultValue={formatInputDate(engagement.completedAt)}
                className={INPUT_CLASS}
              />
            </label>

            <label className="text-muted-foreground flex flex-col gap-1 text-xs">
              Warranty end date
              <input
                type="date"
                name="warrantyEndsAt"
                defaultValue={formatInputDate(engagement.warrantyEndsAt)}
                className={INPUT_CLASS}
              />
            </label>
          </div>

          <label className="text-muted-foreground flex flex-col gap-1 text-xs">
            Coverage notes
            <textarea
              name="coverageNotes"
              rows={3}
              defaultValue={engagement.coverageNotes ?? ''}
              className={INPUT_CLASS}
            />
          </label>

          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            Save details
          </button>
        </GuardedForm>
      </section>

      <section
        className="space-y-4 rounded border p-4"
        aria-labelledby="baselines-heading"
        data-testid="engagement-baselines-section"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 id="baselines-heading" className="text-base font-medium">
              Scope baselines ({baselines.length})
            </h3>
            <p className="text-muted-foreground text-xs">
              Immutable baseline snapshots track agreed scope hashes without
              storing monetary amounts in Cloud tables.
            </p>
          </div>
          <a
            href={approvalsCentreHref()}
            className="text-primary text-xs hover:underline"
          >
            Approval centre
          </a>
        </div>

        {baselines.length === 0 ? (
          <p className="text-muted-foreground rounded border p-3 text-sm">
            No scope baselines recorded yet.
          </p>
        ) : (
          <div className="space-y-3" data-testid="engagement-baselines-list">
            {baselines.map((baseline) => {
              const matchingApproval =
                approvals.find((a) => a.id === baseline.approvalId) ??
                approvals.find(
                  (a) =>
                    a.subjectType === 'scope_baseline' &&
                    a.subjectId === baseline.id
                ) ??
                null
              const needsApproval =
                !baseline.approvalId &&
                (!matchingApproval || matchingApproval.decision !== 'approved')

              return (
                <div
                  key={baseline.id}
                  data-testid={`baseline-card-${baseline.id}`}
                  className="space-y-2 rounded border p-3 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">
                        Baseline v{baseline.sequence}
                      </span>
                      <code className="bg-muted rounded px-1.5 py-0.5 text-xs">
                        {baseline.id}
                      </code>
                      {matchingApproval ? (
                        <ApprovalDecisionBadge
                          decision={matchingApproval.decision}
                        />
                      ) : baseline.approvalId ? (
                        <ApprovalDecisionBadge decision="approved" />
                      ) : (
                        <span className="bg-warn-soft text-warn-fg inline-flex items-center rounded px-2 py-0.5 text-xs font-medium">
                          Unapproved
                        </span>
                      )}
                    </div>
                    <span className="text-muted-foreground text-xs">
                      Created {formatUnixDay(baseline.createdAt)}
                    </span>
                  </div>

                  <dl className="grid gap-1 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="text-muted-foreground inline">
                        Subject hash:{' '}
                      </dt>
                      <dd className="inline">
                        <code
                          data-testid={`baseline-subject-hash-${baseline.id}`}
                        >
                          {baseline.subjectHash}
                        </code>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground inline">
                        Content hash:{' '}
                      </dt>
                      <dd className="inline">
                        <code>{baseline.contentHash}</code>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground inline">
                        Approval ID:{' '}
                      </dt>
                      <dd className="inline">
                        {baseline.approvalId ?? matchingApproval?.id ?? 'None'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground inline">
                        Billing quote reference:{' '}
                      </dt>
                      <dd className="inline">
                        {baseline.snapshot.priceReference?.quoteId ?? 'None'}
                      </dd>
                    </div>
                  </dl>

                  <div className="text-muted-foreground text-xs">
                    <span>
                      {baseline.snapshot.requirements.length} requirements
                    </span>{' '}
                    ·{' '}
                    <span>
                      {baseline.snapshot.deliverables.length} deliverables
                    </span>{' '}
                    ·{' '}
                    <span>
                      {baseline.snapshot.exclusions.length} exclusions
                    </span>{' '}
                    ·{' '}
                    <span>
                      {baseline.snapshot.assumptions.length} assumptions
                    </span>
                  </div>

                  <div
                    className="grid gap-3 pt-1 text-xs md:grid-cols-2"
                    data-testid={`baseline-snapshot-${baseline.id}`}
                  >
                    {baseline.snapshot.requirements.length > 0 ? (
                      <div className="space-y-1">
                        <div className="text-foreground font-medium">
                          Requirements
                        </div>
                        <ul className="list-disc space-y-1 pl-5">
                          {baseline.snapshot.requirements.map((req) => (
                            <li key={req.issueId}>
                              <span className="font-medium">
                                {req.issueId} — {req.title}
                              </span>{' '}
                              <span className="text-muted-foreground">
                                ({req.acceptance.length} acceptance criteria)
                              </span>
                              {req.acceptance.length > 0 ? (
                                <ul className="text-muted-foreground mt-0.5 list-disc space-y-0.5 pl-4">
                                  {req.acceptance.map((criterion, index) => (
                                    <li key={`${req.issueId}-acc-${index}`}>
                                      {criterion}
                                    </li>
                                  ))}
                                </ul>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {baseline.snapshot.deliverables.length > 0 ? (
                      <div className="space-y-1">
                        <div className="text-foreground font-medium">
                          Deliverables
                        </div>
                        <ul className="list-disc space-y-0.5 pl-5">
                          {baseline.snapshot.deliverables.map((del) => (
                            <li key={del.id}>
                              <span className="font-medium">{del.name}</span>{' '}
                              <span className="text-muted-foreground">
                                ({del.id})
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {baseline.snapshot.exclusions.length > 0 ? (
                      <div className="space-y-1">
                        <div className="text-foreground font-medium">
                          Exclusions
                        </div>
                        <ul className="text-muted-foreground list-disc space-y-0.5 pl-5">
                          {baseline.snapshot.exclusions.map(
                            (exclusion, index) => (
                              <li key={`${baseline.id}-exc-${index}`}>
                                {exclusion}
                              </li>
                            )
                          )}
                        </ul>
                      </div>
                    ) : null}

                    {baseline.snapshot.assumptions.length > 0 ? (
                      <div className="space-y-1">
                        <div className="text-foreground font-medium">
                          Assumptions
                        </div>
                        <ul className="text-muted-foreground list-disc space-y-0.5 pl-5">
                          {baseline.snapshot.assumptions.map(
                            (assumption, index) => (
                              <li key={`${baseline.id}-asm-${index}`}>
                                {assumption}
                              </li>
                            )
                          )}
                        </ul>
                      </div>
                    ) : null}
                  </div>

                  {onRequestBaselineApproval && needsApproval ? (
                    <GuardedForm
                      action={onRequestBaselineApproval}
                      data-testid={`request-baseline-approval-${baseline.id}`}
                      className="flex flex-wrap items-end gap-2 border-t pt-2"
                    >
                      <input
                        type="hidden"
                        name="subjectType"
                        value="scope_baseline"
                      />
                      <input
                        type="hidden"
                        name="subjectId"
                        value={baseline.id}
                      />
                      <input
                        type="hidden"
                        name="subjectHash"
                        value={baseline.subjectHash}
                      />
                      <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                        Approval kind
                        <select
                          name="kind"
                          defaultValue="client"
                          className={INPUT_CLASS}
                        >
                          {APPROVAL_KINDS.map((kind) => (
                            <option key={kind} value={kind}>
                              {formatApprovalKind(kind)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                        Approver contact ID (optional)
                        <input
                          type="text"
                          name="approverContactId"
                          placeholder="contact_..."
                          className={INPUT_CLASS}
                        />
                      </label>
                      <button type="submit" className={SECONDARY_BUTTON_CLASS}>
                        Request approval
                      </button>
                    </GuardedForm>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}

        {onCreateBaseline ? (
          <GuardedForm
            action={onCreateBaseline}
            data-testid="create-baseline-form"
            className="space-y-3 border-t pt-3"
          >
            <h4 className="text-sm font-medium">Create scope baseline</h4>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Requirement issue IDs (comma or newline separated)
                <textarea
                  name="requirementIssueIds"
                  rows={2}
                  placeholder="iss_1, iss_2"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Billing quote ID (optional)
                <input
                  type="text"
                  name="quoteId"
                  placeholder="qte_..."
                  className={INPUT_CLASS}
                />
              </label>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Deliverables (one per line)
                <textarea
                  name="deliverables"
                  rows={2}
                  placeholder="Portal UI release"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                Exclusions (one per line)
                <textarea
                  name="exclusions"
                  rows={2}
                  placeholder="Legacy data migration"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="text-muted-foreground flex flex-col gap-1 text-xs md:col-span-2">
                Assumptions (one per line)
                <textarea
                  name="assumptions"
                  rows={2}
                  placeholder="Client supplies staging API credentials"
                  className={INPUT_CLASS}
                />
              </label>
            </div>

            <button type="submit" className={PRIMARY_BUTTON_CLASS}>
              Create scope baseline
            </button>
          </GuardedForm>
        ) : null}
      </section>

      <section
        className="space-y-4 rounded border p-4"
        aria-labelledby="change-orders-heading"
        data-testid="engagement-change-orders-section"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="change-orders-heading" className="text-base font-medium">
            Change orders ({changeOrders.length})
          </h3>
        </div>

        {changeOrders.length === 0 ? (
          <p className="text-muted-foreground rounded border p-3 text-sm">
            No change orders created for this engagement yet.
          </p>
        ) : (
          <div className="overflow-x-auto rounded border">
            <Table data-testid="engagement-change-orders-list">
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead>Key</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Issues</TableHead>
                  <TableHead>Quote ID</TableHead>
                  <TableHead>Subject hash</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {changeOrders.map((co) => (
                  <TableRow key={co.id} className="hover:bg-muted/30">
                    <TableCell className="font-medium whitespace-normal">
                      <a
                        href={changeOrderDetailHref(co.id)}
                        className="text-primary hover:underline"
                      >
                        {co.key}
                      </a>
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      {co.title}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <ChangeOrderStatusBadge status={co.status} />
                    </TableCell>
                    <TableCell className="text-muted-foreground whitespace-normal">
                      {co.issueIds.length}
                    </TableCell>
                    <TableCell className="text-muted-foreground whitespace-normal">
                      {co.quoteId ?? '—'}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <code className="text-xs">{co.subjectHash}</code>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {onCreateChangeOrder ? (
          baselines.length === 0 ? (
            <p className="text-muted-foreground text-xs">
              Create a scope baseline before raising a change order.
            </p>
          ) : (
            <GuardedForm
              action={onCreateChangeOrder}
              data-testid="create-change-order-form"
              className="space-y-3 border-t pt-3"
            >
              <h4 className="text-sm font-medium">Create change order</h4>
              <div className="grid gap-3 md:grid-cols-2">
                <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                  From baseline
                  <select
                    name="fromBaselineId"
                    required
                    defaultValue={baselines[baselines.length - 1]?.id ?? ''}
                    className={INPUT_CLASS}
                  >
                    {baselines.map((b) => (
                      <option key={b.id} value={b.id}>
                        v{b.sequence} ({b.id})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                  Title
                  <input
                    type="text"
                    name="title"
                    required
                    placeholder="Add SAML SSO support"
                    className={INPUT_CLASS}
                  />
                </label>

                <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                  Linked issue IDs (comma or newline separated)
                  <input
                    type="text"
                    name="issueIds"
                    placeholder="iss_..."
                    className={INPUT_CLASS}
                  />
                </label>

                <label className="text-muted-foreground flex flex-col gap-1 text-xs">
                  Linked client request IDs (comma or newline separated)
                  <input
                    type="text"
                    name="clientRequestIds"
                    placeholder="crq_..."
                    className={INPUT_CLASS}
                  />
                </label>
              </div>

              <button type="submit" className={PRIMARY_BUTTON_CLASS}>
                Create change order
              </button>
            </GuardedForm>
          )
        ) : null}
      </section>

      <section
        className="space-y-3 rounded border p-4"
        aria-labelledby="engagement-requests-heading"
        data-testid="engagement-requests-section"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3
            id="engagement-requests-heading"
            className="text-base font-medium"
          >
            Client requests ({requests.length})
          </h3>
          <a
            href={requestsInboxHref()}
            className="text-primary text-xs hover:underline"
          >
            Open requests inbox
          </a>
        </div>

        {requests.length === 0 ? (
          <p className="text-muted-foreground rounded border p-3 text-sm">
            No client requests linked to this engagement.
          </p>
        ) : (
          <div className="overflow-x-auto rounded border">
            <Table data-testid="engagement-requests-list">
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead>Request</TableHead>
                  <TableHead>Subject</TableHead>
                  <TableHead>Classification</TableHead>
                  <TableHead>Disposition</TableHead>
                  <TableHead>AI draft</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {requests.map((req) => {
                  const aiDraft = parseAiTriageAssessment(req.aiAssessment)
                  return (
                    <TableRow key={req.id} className="hover:bg-muted/30">
                      <TableCell className="font-medium whitespace-normal">
                        <a
                          href={requestDetailHref(req.id)}
                          className="text-primary hover:underline"
                        >
                          {formatClientRequestNumber(req.number)}
                        </a>
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        {req.subject ?? req.crmRequest?.subject ?? req.id}
                      </TableCell>
                      <TableCell className="text-muted-foreground whitespace-normal">
                        {formatClientRequestClassification(req.classification)}
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <RequestDispositionBadge
                          disposition={req.disposition}
                        />
                      </TableCell>
                      <TableCell className="text-muted-foreground text-xs whitespace-normal">
                        {aiDraft
                          ? `${aiDraft.recommendedDisposition} (${aiDraft.confidence})`
                          : 'None'}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  )
}
