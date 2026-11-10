'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import type { DecisionInboxItem } from '@876/projects/contracts'
import { StatusChip } from '@/design-system/data/status-dot'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { formatDate } from '@/features/projects/format-date'
import {
  DECISION_STATUS_LABEL,
  decisionStatusLabel,
  decisionStatusTone,
} from './decision-status'

export type DecisionLogProps = {
  projectId: string
  decisions: readonly DecisionInboxItem[]
}

export function decisionRecordHref(projectId: string, decisionId: string) {
  return `/projects/${encodeURIComponent(projectId)}/decisions/${encodeURIComponent(decisionId)}`
}

/** Every decision of the project, filtered by status and plan. */
export function DecisionLog({ projectId, decisions }: DecisionLogProps) {
  const [statuses, setStatuses] = useState<string[]>([])
  const [planId, setPlanId] = useState('')
  const plans = useMemo(() => {
    const byId = new Map<string, string>()
    for (const item of decisions)
      if (item.planId) byId.set(item.planId, item.planKey ?? item.scope.label)
    return [...byId]
  }, [decisions])
  const visible = decisions.filter(
    (item) =>
      (statuses.length === 0 || statuses.includes(item.status)) &&
      (planId === '' || item.planId === planId)
  )

  function toggle(status: string) {
    setStatuses((current) =>
      current.includes(status)
        ? current.filter((value) => value !== status)
        : [...current, status]
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <fieldset className="flex flex-wrap gap-3">
          <legend className="sr-only">Status</legend>
          {Object.keys(DECISION_STATUS_LABEL).map((status) => (
            <label key={status} className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={statuses.includes(status)}
                onChange={() => toggle(status)}
              />
              {decisionStatusLabel(status)}
            </label>
          ))}
        </fieldset>
        <label className="flex items-center gap-1 text-xs">
          Plan
          <select
            value={planId}
            onChange={(event) => setPlanId(event.target.value)}
          >
            <option value="">All plans</option>
            {plans.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {visible.length === 0 ? (
        <ProjectsCard className="text-fg-muted p-4 text-center text-xs">
          No decisions match these filters.
        </ProjectsCard>
      ) : (
        <ul className="flex flex-col gap-2">
          {visible.map((item) => (
            <li key={item.id}>
              <ProjectsCard className="flex flex-wrap items-center gap-3 p-3">
                <span className="text-fg-muted font-mono text-xs">
                  {item.planKey && item.displayId
                    ? `${item.planKey}/${item.displayId}`
                    : (item.displayId ?? item.id)}
                </span>
                <Link
                  href={decisionRecordHref(projectId, item.id)}
                  className="text-fg text-sm font-medium underline underline-offset-4"
                >
                  {item.title}
                </Link>
                <StatusChip tone={decisionStatusTone(item.status)}>
                  {decisionStatusLabel(item.status)}
                </StatusChip>
                <span className="text-fg-muted text-xs">
                  {formatDate(item.decidedAt)}
                </span>
              </ProjectsCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
