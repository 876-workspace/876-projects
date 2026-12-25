'use client'

import type { Project } from '@876/projects/contracts'
import { createElement, type ReactNode } from 'react'
import { useSearchParams, useSelectedLayoutSegments } from 'next/navigation'

import { AdjustmentsHorizontalIcon } from '@/components/ui/icons'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { ProjectMark } from '@/design-system/primitives/project-mark'
import { formatProjectStatus } from '@/features/projects/status-badges'
import { projectStatusTone } from '@/features/projects/status-tones'

import { formatPrecisionDate } from './overview-model.js'
import { ConflictAndErrors, ProjectNameEditor } from './project-properties.js'
import { useProjectMutation } from './use-project-mutation.js'

/** Built once: action icons travel through the phone registry. */
const CUSTOMIZE_ICON = createElement(AdjustmentsHorizontalIcon, {
  'aria-hidden': true,
})

/**
 * The project's header, with its name editable in place. A save that conflicts
 * is explained here, beside the name, on whichever tab is open.
 */
export function ProjectHeader({
  project,
  canEdit,
  memberLabels,
  actions = [],
  quickActions = [],
  controls,
}: {
  project: Project
  canEdit: boolean
  memberLabels: Readonly<Record<string, string>>
  /** Built on the server after its checks. */
  actions?: readonly PageAction[]
  /** The phone's round buttons under the hero. */
  quickActions?: readonly PageAction[]
  /** Inline controls under the header (Follow), and client islands. */
  controls?: ReactNode
}) {
  const mutation = useProjectMutation(project)
  // Only the overview has a layout to edit, and not while it is being edited.
  const onOverview = useSelectedLayoutSegments().every((segment) =>
    segment.startsWith('(')
  )
  const editing = useSearchParams()?.get('customize') === '1'
  const headerActions: readonly PageAction[] =
    onOverview && !editing
      ? [
          ...actions,
          {
            id: 'project.customize',
            kind: 'link',
            href: `/projects/${encodeURIComponent(project.id)}?customize=1`,
            label: 'Customize',
            icon: CUSTOMIZE_ICON,
            placement: 'overflow',
          },
        ]
      : actions
  const leadName = project.leadUserId
    ? (memberLabels[project.leadUserId] ?? 'Unknown member')
    : 'No lead'
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <RecordDetail.Header
        media={<ProjectMark name={project.name} identity={project.identity} />}
        title={
          <ProjectNameEditor
            project={project}
            canEdit={canEdit}
            mutation={mutation}
          />
        }
        name={project.name}
        subtitle={project.key}
        status={{
          label: formatProjectStatus(project.status),
          tone: projectStatusTone(project.status),
        }}
        meta={[
          project.key,
          `Lead: ${leadName}`,
          `Target: ${formatPrecisionDate(project.targetDate, project.targetDatePrecision)}`,
        ]}
        actions={headerActions}
      />
      <RecordDetail.QuickActions actions={quickActions} />
      {controls ? (
        <div className="flex flex-wrap items-center gap-2">{controls}</div>
      ) : null}
      <ConflictAndErrors
        project={project}
        memberLabels={memberLabels}
        mutation={mutation}
      />
    </div>
  )
}
