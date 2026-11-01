'use client'

import Link from 'next/link'
import type { Plan, PlanSummary } from '@876/projects/contracts'
import { StatusChip } from '@/design-system/data/status-dot'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeader } from '@/design-system/primitives/projects-section-header'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { PlanSupersedeForm } from '@/features/collaboration/components/plan-supersede-form'
import {
  TracesToSection,
  type TraceLinkItem,
} from '@/features/projects/traces/traces-to-section'
import { formatDateTime } from '@/features/projects/format-date'
import { ArrowRight, Star } from '@/components/ui/icons'

function buildPlanTraceItems(projectId: string, plan: Plan): TraceLinkItem[] {
  const items: TraceLinkItem[] = []
  for (const assoc of plan.associations) {
    if (assoc.targetType === 'software-entity') {
      items.push({
        id: assoc.targetId,
        kind: 'context',
        label: assoc.title ?? assoc.targetId,
        href: `/projects/${encodeURIComponent(projectId)}/context`,
      })
    } else if (assoc.targetType === 'issue') {
      items.push({
        id: assoc.targetId,
        kind: 'issue',
        label: assoc.title ?? assoc.targetId,
        href: `/issues/${encodeURIComponent(assoc.targetId)}`,
      })
    } else if (assoc.targetType === 'run') {
      items.push({
        id: assoc.targetId,
        kind: 'run',
        label: assoc.title ?? `Run ${assoc.targetId.slice(0, 8)}`,
        href: `/runs/${encodeURIComponent(assoc.targetId)}`,
      })
    }
  }
  for (const pinned of plan.pinnedRuns) {
    if (!items.some((i) => i.kind === 'run' && i.id === pinned.id)) {
      items.push({
        id: pinned.id,
        kind: 'run',
        label: `Run ${pinned.id.slice(0, 8)}`,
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
  canEdit: boolean
}

export function toPlanFriendlyState(status?: string | null): 'Draft' | 'Current' | 'Superseded' | 'Archived' {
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

function friendlyTone(friendly: 'Draft' | 'Current' | 'Superseded' | 'Archived'): 'neutral' | 'positive' | 'warning' {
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
  canEdit,
}: ProjectPlanTabViewProps) {
  const base = `/projects/${encodeURIComponent(projectId)}/plans`

  return (
    <div className="flex flex-col gap-8">
      {/* Primary Project Plan */}
      <section aria-labelledby="primary-plan-heading" className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Star className="size-4 text-warning" />
            <h2 id="primary-plan-heading" className="text-fg text-sm font-semibold uppercase tracking-wider">
              Primary Project Plan
            </h2>
          </div>
          {canEdit && (
            <ProjectsButton href={`${base}/new`} size="sm" className="min-h-[44px]">
              New plan
            </ProjectsButton>
          )}
        </div>

        {primaryPlan ? (
          <ProjectsCard className="flex flex-col gap-4 p-5 border-info/30 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-fg text-lg font-semibold truncate">
                    {primaryPlan.plan.title}
                  </h3>
                  <StatusChip tone={friendlyTone(toPlanFriendlyState(primaryPlan.plan.status))}>
                    {toPlanFriendlyState(primaryPlan.plan.status)}
                  </StatusChip>
                  <span className="border-line bg-surface text-fg-muted rounded-xs border px-1.5 py-0.5 text-xs">
                    Rev {primaryPlan.plan.currentRevision}
                  </span>
                </div>
                {primaryPlan.plan.summary && (
                  <p className="text-fg-body text-sm max-w-prose line-clamp-2">
                    {primaryPlan.plan.summary}
                  </p>
                )}
                <span className="text-fg-subtle text-xs">
                  Updated {formatDateTime(primaryPlan.plan.updatedAt)}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <ProjectsButton
                  href={`${base}/${encodeURIComponent(primaryPlan.plan.id)}`}
                  variant="secondary"
                  size="sm"
                  className="min-h-[44px]"
                >
                  <span>Open plan</span>
                  <ArrowRight className="size-3.5" />
                </ProjectsButton>
              </div>
            </div>

            <TracesToSection
              items={buildPlanTraceItems(projectId, primaryPlan.plan)}
              compact
            />

            {/* Lineage History */}
            {primaryPlan.lineage.length > 0 && (
              <div className="border-line border-t pt-3">
                <h4 className="text-caption text-fg-muted font-medium mb-1.5">Lineage History:</h4>
                <div className="flex flex-col gap-1.5">
                  {primaryPlan.lineage.map((item) => (
                    <div key={item.id} className="text-fg-body text-xs flex flex-wrap items-baseline gap-1.5">
                      {item.predecessorIds.includes(primaryPlan.plan.id) ? (
                        <span>
                          Superseded by successor plan{' '}
                          <Link
                            href={`${base}/${encodeURIComponent(item.successorId)}`}
                            className="text-info underline hover:text-info/80"
                          >
                            {item.successorId}
                          </Link>
                        </span>
                      ) : (
                        <span>
                          Replaces {item.predecessorIds.length} previous plan(s)
                        </span>
                      )}
                      <span className="text-fg-subtle">· {formatDateTime(item.createdAt)}</span>
                      {item.reason && <span className="text-fg-muted italic">({item.reason})</span>}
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
                  candidates={allCandidates.filter((c) => c.id !== primaryPlan.plan.id)}
                />
              </div>
            )}
          </ProjectsCard>
        ) : (
          <ProjectsCard className="p-6 text-center">
            <p className="text-fg-muted text-sm">No primary plan set for this project.</p>
            <p className="text-fg-subtle mt-1 text-xs">
              Create a plan or designate an existing plan as primary to guide delivery.
            </p>
          </ProjectsCard>
        )}
      </section>

      {/* Supporting Plans */}
      <section aria-labelledby="supporting-plans-heading" className="flex flex-col gap-3">
        <ProjectsSectionHeader
          title="Supporting Plans"
          detail={`${supportingPlans.length} plans`}
        />
        {supportingPlans.length === 0 ? (
          <ProjectsCard className="p-4 text-center text-fg-muted text-xs">
            No supporting project plans found.
          </ProjectsCard>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {supportingPlans.map((plan) => {
              const friendly = toPlanFriendlyState(plan.status)
              return (
                <ProjectsCard key={plan.id} className="flex flex-col justify-between gap-3 p-4">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`${base}/${encodeURIComponent(plan.id)}`}
                        className="text-fg hover:text-info font-medium text-sm truncate hover:underline"
                      >
                        {plan.title}
                      </Link>
                      <StatusChip tone={friendlyTone(friendly)}>{friendly}</StatusChip>
                    </div>
                    {plan.summary && (
                      <p className="text-fg-muted text-xs line-clamp-2">{plan.summary}</p>
                    )}
                  </div>
                  <TracesToSection
                    items={buildPlanTraceItems(projectId, plan)}
                    compact
                  />
                  <div className="flex items-center justify-between text-fg-subtle text-[11px] pt-1 border-t border-line">
                    <span>Rev {plan.currentRevision} · {plan.kind}</span>
                    <span>{formatDateTime(plan.updatedAt)}</span>
                  </div>
                </ProjectsCard>
              )
            })}
          </div>
        )}
      </section>

      {/* Issue Plans */}
      <section aria-labelledby="issue-plans-heading" className="flex flex-col gap-3">
        <ProjectsSectionHeader
          title="Issue Plans"
          detail={`${issuePlans.length} plans`}
        />
        {issuePlans.length === 0 ? (
          <ProjectsCard className="p-4 text-center text-fg-muted text-xs">
            No issue plans attached to this project.
          </ProjectsCard>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {issuePlans.map((plan) => {
              const friendly = toPlanFriendlyState(plan.status)
              const issueLink = plan.associations.find((a) => a.targetType === 'issue')
              return (
                <ProjectsCard key={plan.id} className="flex flex-col justify-between gap-3 p-4">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`${base}/${encodeURIComponent(plan.id)}`}
                        className="text-fg hover:text-info font-medium text-sm truncate hover:underline"
                      >
                        {plan.title}
                      </Link>
                      <StatusChip tone={friendlyTone(friendly)}>{friendly}</StatusChip>
                    </div>
                    {issueLink && (
                      <span className="text-fg-subtle font-mono text-xs">
                        Linked issue: {issueLink.title || issueLink.targetId}
                      </span>
                    )}
                  </div>
                  <TracesToSection
                    items={buildPlanTraceItems(projectId, plan)}
                    compact
                  />
                  <div className="flex items-center justify-between text-fg-subtle text-[11px] pt-1 border-t border-line">
                    <span>Rev {plan.currentRevision}</span>
                    <span>{formatDateTime(plan.updatedAt)}</span>
                  </div>
                </ProjectsCard>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
