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
  planRef,
  memberLabels,
}: {
  orgId: string
  projectId: string
  planRef: string
  memberLabels: ReturnType<typeof loadMemberLabels>
}) {
  const [plan, milestones, types] = await Promise.all([
    projects.plans.retrieve(orgId, projectId, planRef),
    projects.milestones.list(orgId, projectId),
    projects.workItemTypes.list(orgId),
  ])
  if (plan.error)
    return (
      <ProjectsNotice
        title="The plan could not be loaded"
        description={plan.error.message}
      />
    )
  if (milestones.error)
    return (
      <ProjectsNotice
        title={`${termLabel('milestone', { plural: true })} could not be loaded`}
        description={milestones.error.message}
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
      milestones={milestones.data.data.map((milestone) => ({
        id: milestone.id,
        label: milestone.name,
      }))}
      workItemTypes={(types.data?.data ?? [])
        .filter((type) => type.archivedAt === null)
        .map((type) => ({ key: type.key, label: type.name }))}
      milestoneOwnerField={
        <Suspense fallback={<ProjectsSkeleton className="h-10" />}>
          <PlanMilestoneOwnerField members={memberLabels} />
        </Suspense>
      }
    />
  )
}
export default async function PlanWorkPage({
  params,
}: {
  params: Promise<{ projectId: string; planRef: string }>
}) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId, planRef } = await params
  const memberLabels = loadMemberLabels(orgId)
  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow={
          <Link
            href={`/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planRef)}`}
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
          planRef={planRef}
          memberLabels={memberLabels}
        />
      </Suspense>
    </div>
  )
}

async function PlanMilestoneOwnerField({
  members,
}: {
  members: ReturnType<typeof loadMemberLabels>
}) {
  const result = await members
  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor="milestone-owner"
        className="text-fg text-[12.5px] font-medium"
      >
        Owner (optional)
      </label>
      <ProjectsNativeSelect
        id="milestone-owner"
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
          title={`${termLabel('milestone')} owner options could not be loaded`}
          description={result.error.message}
        />
      ) : null}
    </div>
  )
}
