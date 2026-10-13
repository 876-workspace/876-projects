'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { Plan, PlanSummary } from '@876/projects/contracts'
import { plansClient } from '@/lib/client/plans'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export function PlanSupersedeForm({
  plan,
  candidates,
}: {
  plan: Plan
  candidates: readonly PlanSummary[]
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const targets = [
    {
      targetType: 'project' as const,
      targetId: plan.projectId,
      title: 'This project',
    },
    ...plan.associations.filter((link) =>
      ['issue', 'milestone'].includes(link.targetType)
    ),
  ]
  if (!targets.length || !candidates.length) return null
  return (
    <details className="text-[12.5px]">
      <summary className="text-info cursor-pointer">Supersede plan</summary>
      <form
        className="mt-3 flex flex-col gap-3"
        onSubmit={async (event) => {
          event.preventDefault()
          const data = new FormData(event.currentTarget)
          const target = targets[Number(data.get('target'))]
          if (
            !target ||
            !['project', 'issue', 'milestone'].includes(target.targetType)
          )
            return
          const targetType = target.targetType
          if (
            targetType !== 'project' &&
            targetType !== 'issue' &&
            targetType !== 'milestone'
          )
            return
          setPending(true)
          setError(null)
          const result = await plansClient.supersede(plan.projectId, plan.id, {
            predecessorIds: data.getAll('predecessor').map(String),
            targetType,
            targetId: target.targetId,
            reason: String(data.get('reason') ?? ''),
          })
          setPending(false)
          if (result.error) setError(result.error.message)
          else router.refresh()
        }}
      >
        <p className="text-fg-muted">
          Make this the current plan. Previous plans and their evidence remain
          available.
        </p>
        <label>
          Work this plan replaces
          <select
            name="target"
            className="bg-surface border-line mt-1 w-full rounded border p-2"
          >
            {targets.map((target, index) => (
              <option key={index} value={index}>
                {target.title ?? target.targetType}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="flex max-h-48 flex-col gap-2 overflow-y-auto">
          <legend className="mb-2">Previous plans</legend>
          {candidates.map((candidate) => (
            <label key={candidate.id} className="flex items-start gap-2">
              <input
                type="checkbox"
                name="predecessor"
                value={candidate.id}
                className="mt-1"
              />
              {candidate.title}
            </label>
          ))}
        </fieldset>
        <label>
          Reason (optional)
          <textarea
            name="reason"
            maxLength={2000}
            className="bg-surface border-line mt-1 w-full rounded border p-2"
          />
        </label>
        {error ? (
          <ProjectsNotice
            title="Plan could not be superseded"
            description={error}
          />
        ) : null}
        <ProjectsButton type="submit" disabled={pending}>
          {pending ? 'Updating…' : 'Make current plan'}
        </ProjectsButton>
      </form>
    </details>
  )
}
