import Link from 'next/link'
import { Suspense } from 'react'
import { PlanWorkForm } from '@/features/collaboration/components/plan-work-form'
import { loadMemberLabels } from '@/features/projects/member-labels'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { termLabel } from '@876/projects/vocabulary'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNativeSelect } from '@/design-system/primitives/projects-native-select'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata = { title: 'Plan work' }
async function WorkData({
  orgId,
  projectId,
  planId,
  memberLabels,
}: {
  orgId: string
  projectId: string
  planId: string
  memberLabels: ReturnType<typeof loadMemberLabels>
}) {
  const [plan, goals, types] = await Promise.all([
    projects.plans.retrieve(orgId, projectId, planId),
    projects.goals.list(orgId, projectId),
    projects.workItemTypes.list(orgId),
  ])
  if (plan.error)
    return (
      <ProjectsNotice
        title="The plan could not be loaded"
        description={plan.error.message}
      />
    )
  if (goals.error)
    return (
      <ProjectsNotice
        title={`${termLabel('goal', { plural: true })} could not be loaded`}
        description={goals.error.message}
      />
    )
  if (types.error)
    return (
      <ProjectsNotice
        title="Work item types could not be loaded"
        description={types.error.message}
      />
    )
  return (
    <PlanWorkForm
      projectId={projectId}

      initialPlan={plan.data}
      goals={goals.data.data.map((goal) => ({
        id: goal.id,
        label: goal.name,
      }))}
      workItemTypes={(types.data?.data ?? [])
        .filter((type) => type.archivedAt === null)
        .map((type) => ({ key: type.key, label: type.name }))}
      goalOwnerField={
        <Suspense fallback={<ProjectsSkeleton className="h-10" />}>
          <PlanGoalOwnerField members={memberLabels} />
        </Suspense>
      }
    />
  )
}
export default async function PlanWorkPage({
  params,
}: {
  params: Promise<{ projectId: string; planId: string }>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()
  const { projectId, planId } = await params
  const memberLabels = loadMemberLabels(orgId)
  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow={
          <Link
            href={`/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}`}
            className="hover:text-fg"
          >
            Plan
          </Link>
        }
        title="Create or link work"
      />
      <Suspense fallback={<ProjectsSkeleton className="h-40" />}>
        <WorkData
          orgId={orgId}
          projectId={projectId}
          planId={planId}
          memberLabels={memberLabels}
        />
      </Suspense>
    </div>
  )
}

async function PlanGoalOwnerField({
  members,
}: {
  members: ReturnType<typeof loadMemberLabels>
}) {
  const result = await members
  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor="goal-owner"
        className="text-fg text-small font-medium"
      >
        Owner (optional)
      </label>
      <ProjectsNativeSelect
        id="goal-owner"
        name="ownerUserId"
        className="w-full"
      >
        <option value="">Unassigned</option>
        {Object.entries(result.labels).map(([userId, label]) => (
          <option key={userId} value={userId}>
            {label}
          </option>
        ))}
      </ProjectsNativeSelect>
      {result.error ? (
        <ProjectsNotice
          title={`${termLabel('goal')} owner options could not be loaded`}
          description={result.error.message}
        />
      ) : null}
    </div>
  )
}
