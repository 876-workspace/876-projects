'use client'

import { useSearchParams } from 'next/navigation'

import {
  RecordSectionTabs,
  type RecordSectionIcon,
} from '@/features/records/record-section-tabs'

import { resolveRunSection, runSectionLabels } from '../lib/run-sections'

type Label = ReturnType<typeof runSectionLabels>[number]

const ICONS: Record<Label, RecordSectionIcon> = {
  Overview: 'overview',
  Plan: 'plans',
  Steps: 'work',
  Tasks: 'work',
  Orchestration: 'software',
  Briefs: 'docs',
  Reports: 'docs',
  Decisions: 'decisions',
  Verification: 'verification',
  Development: 'code',
  Runtime: 'time',
  Activity: 'activity',
  'Transcripts & traces': 'discussion',
}

/** What a section's address keeps from the current one. */
const KEPT = ['issueRef', 'reportCursor', 'activityCursor']

/** A run's sections. They are one route, told apart by `section`. */
export function RunSectionTabs({
  runId,
  canViewTranscripts = false,
}: {
  runId: string
  canViewTranscripts?: boolean
}) {
  const search = useSearchParams()
  const hrefFor = (section: string) => {
    const params = new URLSearchParams({ section })
    for (const key of KEPT) {
      const value = search?.get(key)
      if (value) params.set(key, value)
    }
    if (section === 'plan' && search?.get('readPlan') === 'true')
      params.set('readPlan', 'true')
    params.delete(section === 'reports' ? 'reportCursor' : 'activityCursor')
    return `/runs/${encodeURIComponent(runId)}?${params}`
  }
  const active = resolveRunSection(
    { section: search?.get('section') ?? undefined },
    canViewTranscripts
  )
  return (
    <RecordSectionTabs
      label="Run sections"
      activeHref={hrefFor(active)}
      tabs={runSectionLabels(canViewTranscripts).map((label) => ({
        label,
        href: hrefFor(label.toLowerCase()),
        icon: ICONS[label],
      }))}
    />
  )
}
