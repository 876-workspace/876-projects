import { Suspense } from 'react'
import type { AccessContext } from '@876/projects/shared/core/access/index'
import { notFound } from 'next/navigation'

import { FlagIcon } from '@/components/ui/icons'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { IconTile } from '@/design-system/primitives/icon-tile'
import { ClientVisibleToggle } from '@/features/collaboration/components/client-visible-toggle'
import { FollowData } from '@/features/collaboration/components/follow-data'
import { RecordStepper } from '@/features/records/record-stepper'
import { canAccess } from '@/lib/auth/access-context'
import { loadGoal, loadProject } from '@/lib/records/loaders'
import { recordDisplayName } from '@/lib/records/display-name'
import { getGoalVisibility } from '@/lib/visibility'

import { goalQuickActions, goalRecordActions } from '../_lib/goal-actions'

const STATUS = {
  completed: { label: 'Completed', tone: 'positive' },
  canceled: { label: 'Canceled', tone: 'neutral' },
  open: { label: 'Open', tone: 'info' },
} as const

/** The goal's header, drawn by its layout. */
export async function GoalRecordHeader({
  orgId,
  userId,
  goalId,
  access,
}: {
  orgId: string
  userId: string
  goalId: string
  access: AccessContext
}) {
  const result = await loadGoal(orgId, goalId)
  if (result.error?.code === 'projects/goal-not-found') notFound()
  // The page under this says why the goal could not be read.
  if (result.error || !result.data) return null
  const { goal } = result.data
  const canEdit = canAccess(access, 'projects.edit')
  const [project, visible] = await Promise.all([
    loadProject(orgId, goal.projectId),
    canEdit ? getGoalVisibility(orgId, goal.id) : Promise.resolve(null),
  ])
  const key = `${project.data?.key ?? 'PROJECT'} · ${goal.key}`
  const base = `/goals/${encodeURIComponent(goal.id)}`

  return (
    <>
      <RecordStepper
        resource="projects.goals"
        recordId={goal.id}
        basePath="/goals"
        listLabel="Goals"
        noun="goal"
      />
      <RecordDetail.Header
        media={
          <IconTile tone="blue" variant="solid" size="xl">
            <FlagIcon aria-hidden="true" />
          </IconTile>
        }
        title={goal.name}
        subtitle={key}
        status={
          STATUS[
            goal.status === 'completed' || goal.status === 'canceled'
              ? goal.status
              : 'open'
          ]
        }
        meta={[
          <span key="key" className="font-mono">
            {key}
          </span>,
          recordDisplayName(
            project.data?.name,
            'Project unavailable',
            goal.projectId
          ),
        ]}
        actions={goalRecordActions({
          editHref: canEdit ? `${base}/edit` : undefined,
          cloneHref: canAccess(access, 'projects.create')
            ? `${base}/clone`
            : undefined,
        })}
      />
      <RecordDetail.QuickActions
        actions={goalQuickActions({ id: goal.id, canComment: canEdit })}
      />
      <div className="flex flex-wrap items-center gap-1.5">
        <Suspense fallback={null}>
          <FollowData
            orgId={orgId}
            userId={userId}
            subjectType="goal"
            subjectId={goal.id}
          />
        </Suspense>
        {canEdit && visible !== null ? (
          <ClientVisibleToggle
            endpoint={`/api/goals/${encodeURIComponent(goal.id)}/visibility`}
            initialVisible={visible}
            label={goal.name}
          />
        ) : null}
      </div>
    </>
  )
}
