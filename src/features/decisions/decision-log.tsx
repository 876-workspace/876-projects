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
  const [query, setQuery] = useState('')
  const plans = useMemo(() => {
    const byId = new Map<string, string>()
    for (const item of decisions)
      if (item.planId) byId.set(item.planId, item.planKey ?? item.scope.label)
    return [...byId]
  }, [decisions])
  const trimmed = query.trim().toLowerCase()
  const visible = decisions.filter((item) => {
    if (statuses.length > 0 && !statuses.includes(item.status)) return false
    if (planId !== '' && item.planId !== planId) return false
    if (!trimmed) return true
    return (
      item.title.toLowerCase().includes(trimmed) ||
      (item.displayId ?? '').toLowerCase().includes(trimmed) ||
      (item.category ?? '').toLowerCase().includes(trimmed) ||
      (item.sourceRef ?? '').toLowerCase().includes(trimmed) ||
      (item.bodyMarkdown ?? '').toLowerCase().includes(trimmed)
    )
  })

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
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search decisions"
          aria-label="Search decisions"
          className="border-line bg-surface text-fg placeholder:text-fg-muted focus-visible:outline-info h-8 w-56 max-w-full rounded-md border px-2.5 text-xs focus-visible:outline-2"
        />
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
              <ProjectsCard className="flex flex-col gap-1.5 p-3">
                <div className="flex flex-wrap items-center gap-3">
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
                  {item.category ? (
                    <span className="border-line bg-muted text-fg-muted rounded px-1.5 py-0.5 text-[11px]">
                      {item.category}
                    </span>
                  ) : null}
                  <StatusChip tone={decisionStatusTone(item.status)}>
                    {decisionStatusLabel(item.status)}
                  </StatusChip>
                  <span className="text-fg-muted text-xs">
                    {formatDate(item.decidedAt)}
                  </span>
                  {item.provenance === 'git' && item.sourceRef ? (
                    <span className="text-fg-muted font-mono text-[11px]">
                      {item.sourceRef}
                    </span>
                  ) : null}
                </div>
                {item.bodyMarkdown?.trim() ? (
                  <p className="text-fg-muted line-clamp-1 text-xs">
                    {item.bodyMarkdown.trim().split('\n')[0]}
                  </p>
                ) : null}
              </ProjectsCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
