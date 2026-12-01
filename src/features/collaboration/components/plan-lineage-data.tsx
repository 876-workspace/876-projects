import Link from 'next/link'
import type { Plan } from '@876/projects/contracts'
import { formatDateTime } from '@/features/projects/format-date'
import { projects } from '@/lib/clients/projects'
import { PlanSupersedeForm } from './plan-supersede-form.js'
import { Callout } from '@/design-system/data/callout'

export async function PlanLineageData({
  orgId,
  plan,
  canEdit,
}: {
  orgId: string
  plan: Plan
  canEdit: boolean
}) {
  const [history, candidates] = await Promise.all([
    projects.plans.lineage(orgId, plan.projectId, plan.id),
    canEdit
      ? projects.plans.list(orgId, plan.projectId, { limit: 100 })
      : Promise.resolve(null),
  ])
  if (history.error)
    return (
      <Callout tone="negative" role="alert" label="Plan history unavailable">
        {history.error.message}
      </Callout>
    )
  return (
    <section className="flex flex-col gap-3">
      {history.data.data.map((lineage) => (
        <div key={lineage.id} className="text-fg-muted text-small">
          {lineage.predecessorIds.includes(plan.id) ? (
            <>
              Superseded by{' '}
              <Link
                className="text-info underline"
                href={`/projects/${encodeURIComponent(plan.projectId)}/plans/${encodeURIComponent(lineage.successorId)}`}
              >
                successor plan
              </Link>
            </>
          ) : (
            <>
              Replaces {lineage.predecessorIds.length} previous{' '}
              {lineage.predecessorIds.length === 1 ? 'plan' : 'plans'}
            </>
          )}
          {' · '}
          {formatDateTime(lineage.createdAt)}
          {lineage.reason ? <p>{lineage.reason}</p> : null}
        </div>
      ))}
      {candidates?.error ? (
        <Callout tone="negative" role="alert" label="Plan choices unavailable">
          {candidates.error.message}
        </Callout>
      ) : null}
      {canEdit && candidates?.data ? (
        <PlanSupersedeForm
          plan={plan}
          candidates={candidates.data.data.filter(
            (item) => item.id !== plan.id
          )}
        />
      ) : null}
    </section>
  )
}
