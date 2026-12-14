'use client'

import { recordDisplayName } from '@/lib/records/display-name'
import Link from 'next/link'
import type { Plan, PlanSummary } from '@876/projects/contracts'
import { Badge } from '@/design-system/primitives/badge'
import { PlanSupersedeForm } from '@/features/collaboration/components/plan-supersede-form'
import {
  TracesToSection,
  type TraceLinkItem,
} from '@/features/projects/traces/traces-to-section'
import { formatDateTime } from '@/features/projects/format-date'
import { ArrowRight, Star } from '@/components/ui/icons'
import { buttonVariants } from '@/design-system/primitives/button'
import { cn } from '@/lib/utils'
import { Card } from '@/design-system/data/card'
import { SectionHeader } from '@/components/patterns/section'

function buildPlanTraceItems(projectId: string, plan: Plan): TraceLinkItem[] {
  const items: TraceLinkItem[] = []
  for (const assoc of plan.associations) {
    if (assoc.targetType === 'software-entity') {
      items.push({
        id: assoc.targetId,
        kind: 'context',
        label: recordDisplayName(assoc.title, 'Context record', assoc.targetId),
        href: `/projects/${encodeURIComponent(projectId)}/context`,
      })
    } else if (assoc.targetType === 'issue') {
      items.push({
        id: assoc.targetId,
        kind: 'issue',
        label: recordDisplayName(assoc.title, 'Linked issue', assoc.targetId),
        href: `/issues/${encodeURIComponent(assoc.targetId)}`,
      })
    } else if (assoc.targetType === 'run') {
      items.push({
        id: assoc.targetId,
        kind: 'run',
        label: recordDisplayName(assoc.title, 'Linked run', assoc.targetId),
        href: `/runs/${encodeURIComponent(assoc.targetId)}`,
      })
    }
  }
  for (const pinned of plan.pinnedRuns) {
    if (!items.some((i) => i.kind === 'run' && i.id === pinned.id)) {
      items.push({
        id: pinned.id,
        kind: 'run',
        label: 'Pinned run',
        href: `/runs/${encodeURIComponent(pinned.id)}`,
      })
    }
  }
  return items
}

export type LineageItem = {
  id: string
  successorId: string
  predecessorIds: string[]
  reason: string | null
  createdAt: number
}

export type ProjectPlanTabViewProps = {
  projectId: string
  primaryPlan: {
    plan: Plan
    lineage: LineageItem[]
  } | null
  supportingPlans: Plan[]
  issuePlans: Plan[]
  allCandidates: PlanSummary[]
  filtered?: boolean
  canEdit: boolean
}

export function toPlanFriendlyState(
  status?: string | null
): 'Draft' | 'Current' | 'Superseded' | 'Archived' {
  switch (status) {
    case 'draft':
      return 'Draft'
    case 'active':
      return 'Current'
    case 'superseded':
      return 'Superseded'
    case 'completed':
    case 'archived':
      return 'Archived'
    default:
      return 'Current'
  }
}

function friendlyTone(
  friendly: 'Draft' | 'Current' | 'Superseded' | 'Archived'
): 'neutral' | 'positive' | 'warning' {
  switch (friendly) {
    case 'Current':
      return 'positive'
    case 'Superseded':
      return 'warning'
    case 'Draft':
    case 'Archived':
    default:
      return 'neutral'
  }
}

export function ProjectPlanTabView({
  projectId,
  primaryPlan,
  supportingPlans,
  issuePlans,
  allCandidates,
  filtered = false,
  canEdit,
}: ProjectPlanTabViewProps) {
  const base = `/projects/${encodeURIComponent(projectId)}/plans`

  return (
    <div className="flex flex-col gap-8">
      {/* Primary Project Plan */}
      <section
        aria-labelledby="primary-plan-heading"
        className="flex flex-col gap-3"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Star className="text-warning size-4" />
            <h2
              id="primary-plan-heading"
              className="text-fg text-sm font-semibold tracking-wider uppercase"
            >
              Primary Project Plan
            </h2>
          </div>
          {canEdit && (
            <Link
              href={`${base}/new`}
              className={cn(buttonVariants({ size: 'sm' }), 'min-h-[44px]')}
            >
              New plan
            </Link>
          )}
        </div>

        {primaryPlan ? (
          <Card className="border-info/30 flex flex-col gap-4 p-5 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-fg truncate text-lg font-semibold">
                    {primaryPlan.plan.title}
                  </h3>
                  <Badge
                    tone={friendlyTone(
                      toPlanFriendlyState(primaryPlan.plan.status)
                    )}
                  >
                    {toPlanFriendlyState(primaryPlan.plan.status)}
                  </Badge>
                  <span className="border-line bg-raised text-fg-muted rounded-xs border px-1.5 py-0.5 text-xs">
                    Rev {primaryPlan.plan.currentRevision}
                  </span>
                </div>
                {primaryPlan.plan.summary && (
                  <p className="text-fg-body line-clamp-2 max-w-prose text-sm">
                    {primaryPlan.plan.summary}
                  </p>
                )}
                <span className="text-fg-muted text-xs">
                  Updated {formatDateTime(primaryPlan.plan.updatedAt)}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Link
                  href={`${base}/${encodeURIComponent(primaryPlan.plan.id)}`}
                  className={cn(
                    buttonVariants({ variant: 'secondary', size: 'sm' }),
                    'min-h-[44px]'
                  )}
                >
                  <span>Open plan</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>
            </div>

            <TracesToSection
              items={buildPlanTraceItems(projectId, primaryPlan.plan)}
              compact
            />

            {/* Lineage History */}
            {primaryPlan.lineage.length > 0 && (
              <div className="border-line border-t pt-3">
                <h4 className="text-caption text-fg-muted mb-1.5 font-medium">
                  Lineage History:
                </h4>
                <div className="flex flex-col gap-1.5">
                  {primaryPlan.lineage.map((item) => (
                    <div
                      key={item.id}
                      className="text-fg-body flex flex-wrap items-baseline gap-1.5 text-xs"
                    >
                      {item.predecessorIds.includes(primaryPlan.plan.id) ? (
                        <span>
                          Superseded by successor plan{' '}
                          <Link
                            href={`${base}/${encodeURIComponent(item.successorId)}`}
                            className="text-info hover:text-info/80 underline"
                          >
                            {item.successorId}
                          </Link>
                        </span>
                      ) : (
                        <span>
                          Replaces {item.predecessorIds.length} previous plan(s)
                        </span>
                      )}
                      <span className="text-fg-muted">
                        · {formatDateTime(item.createdAt)}
                      </span>
                      {item.reason && (
                        <span className="text-fg-muted italic">
                          ({item.reason})
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Supersede Flow */}
            {canEdit && (
              <div className="border-line border-t pt-3">
                <PlanSupersedeForm
                  plan={primaryPlan.plan}
                  candidates={allCandidates.filter(
                    (c) => c.id !== primaryPlan.plan.id
                  )}
                />
              </div>
            )}
          </Card>
        ) : (
          <Card className="p-6 text-center">
            <p className="text-fg-muted text-sm">
              {filtered
                ? 'No primary plan matches this view.'
                : 'No primary plan set for this project.'}
            </p>
            {!filtered ? (
              <p className="text-fg-muted mt-1 text-xs">
                Create a plan or designate an existing plan as primary to guide
                delivery.
              </p>
            ) : null}
          </Card>
        )}
      </section>

      {/* Supporting Plans */}
      <section
        aria-labelledby="supporting-plans-heading"
        className="flex flex-col gap-3"
      >
        <SectionHeader
          title="Supporting Plans"
          detail={`${supportingPlans.length} plans`}
        />
        {supportingPlans.length === 0 ? (
          <Card className="text-fg-muted p-4 text-center text-xs">
            No supporting project plans found.
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {supportingPlans.map((plan) => {
              const friendly = toPlanFriendlyState(plan.status)
              return (
                <Card
                  className="flex flex-col justify-between gap-3 p-4"
                  key={plan.id}
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`${base}/${encodeURIComponent(plan.id)}`}
                        className="text-fg hover:text-info truncate text-sm font-medium hover:underline"
                      >
                        {plan.title}
                      </Link>
                      <Badge tone={friendlyTone(friendly)}>{friendly}</Badge>
                    </div>
                    {plan.summary && (
                      <p className="text-fg-muted line-clamp-2 text-xs">
                        {plan.summary}
                      </p>
                    )}
                  </div>
                  <TracesToSection
                    items={buildPlanTraceItems(projectId, plan)}
                    compact
                  />
                  <div className="text-fg-muted border-line flex items-center justify-between border-t pt-1 text-[11px]">
                    <span>
                      Rev {plan.currentRevision} · {plan.kind}
                    </span>
                    <span>{formatDateTime(plan.updatedAt)}</span>
                  </div>
                </Card>
              )
            })}
          </div>
        )}
      </section>

      {/* Issue Plans */}
      <section
        aria-labelledby="issue-plans-heading"
        className="flex flex-col gap-3"
      >
        <SectionHeader
          title="Issue Plans"
          detail={`${issuePlans.length} plans`}
        />
        {issuePlans.length === 0 ? (
          <Card className="text-fg-muted p-4 text-center text-xs">
            No issue plans attached to this project.
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {issuePlans.map((plan) => {
              const friendly = toPlanFriendlyState(plan.status)
              const issueLink = plan.associations.find(
                (a) => a.targetType === 'issue'
              )
              return (
                <Card
                  className="flex flex-col justify-between gap-3 p-4"
                  key={plan.id}
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`${base}/${encodeURIComponent(plan.id)}`}
                        className="text-fg hover:text-info truncate text-sm font-medium hover:underline"
                      >
                        {plan.title}
                      </Link>
                      <Badge tone={friendlyTone(friendly)}>{friendly}</Badge>
                    </div>
                    {issueLink && (
                      <span className="text-fg-muted font-mono text-xs">
                        Linked issue: {recordDisplayName(issueLink.title, 'Unavailable', issueLink.targetId)}
                      </span>
                    )}
                  </div>
                  <TracesToSection
                    items={buildPlanTraceItems(projectId, plan)}
                    compact
                  />
                  <div className="text-fg-muted border-line flex items-center justify-between border-t pt-1 text-[11px]">
                    <span>Rev {plan.currentRevision}</span>
                    <span>{formatDateTime(plan.updatedAt)}</span>
                  </div>
                </Card>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
