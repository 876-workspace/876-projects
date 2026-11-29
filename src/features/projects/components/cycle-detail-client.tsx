'use client'

import type { Cycle, Issue } from '@876/projects/contracts'
import { useState } from 'react'

import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { CycleHeader } from '@/features/projects/components/cycle-header'
import { CycleIssuePicker } from '@/features/projects/components/cycle-issue-picker'
import { CycleIssues } from '@/features/projects/components/cycle-issues'

export function CycleDetailClient({
  cycle,
  projectName,
  assignedIssues,
  unassignedIssues,
  canEdit,
}: {
  cycle: Cycle
  projectName: string | null
  assignedIssues: readonly Issue[]
  unassignedIssues: readonly Issue[]
  canEdit: boolean
}) {
  const [error, setError] = useState<{ code: string; message: string } | null>(null)

  return (
    <div className="space-y-6">
      {error ? (
        <ProjectsNotice title="The cycle could not be updated" description={error.message} />
      ) : null}
      <CycleHeader
        cycle={cycle}
        projectName={projectName}
        canEdit={canEdit}
        onError={setError}
      />
      <CycleIssues
        cycleId={cycle.id}
        assignedIssues={assignedIssues}
        onError={setError}
      />
      {canEdit ? (
        <CycleIssuePicker
          cycleId={cycle.id}
          unassignedIssues={unassignedIssues}
          onError={setError}
        />
      ) : null}
    </div>
  )
}
