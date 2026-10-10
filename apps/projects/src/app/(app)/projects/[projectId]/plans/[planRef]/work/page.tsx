import { Suspense } from 'react'
import { AppError } from '@876/ui/app-error'
import { PageBreadcrumb } from '@/components/page-breadcrumb'
import { PlanWorkForm } from '@/features/collaboration/components/plan-work-form'
import { loadMemberLabels } from '@/features/projects/member-labels'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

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
  const [plan, phases, types] = await Promise.all([
    projects.plans.retrieve(orgId, projectId, planRef),
    projects.milestones.list(orgId, projectId),
    projects.workItemTypes.list(orgId),
  ])
  if (plan.error) return <AppError error={plan.error} variant="banner" />
  if (phases.error) return <AppError error={phases.error} variant="banner" />
  if (types.error) return <AppError error={types.error} variant="banner" />
  return (
    <PlanWorkForm
      projectId={projectId}
      initialPlan={plan.data}
      phases={phases.data.data.map((phase) => ({
        id: phase.id,
        label: phase.name,
      }))}
      workItemTypes={(types.data?.data ?? [])
        .filter((type) => type.archivedAt === null)
        .map((type) => ({ key: type.key, label: type.name }))}
      phaseOwnerField={
        <Suspense fallback={<div className="bg-muted h-10 animate-pulse" />}>
          <PlanPhaseOwnerField members={memberLabels} />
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
  const { orgId } = await requireProjectsContext()
  const { projectId, planRef } = await params
  const memberLabels = loadMemberLabels(orgId)
  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <PageBreadcrumb
        href={`/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planRef)}`}
        label="Plan"
        className="mb-6"
      />
      <h1 className="876-page-title mb-6">Create or link work</h1>
      <Suspense fallback={<div className="bg-muted h-40 animate-pulse" />}>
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

async function PlanPhaseOwnerField({
  members,
}: {
  members: ReturnType<typeof loadMemberLabels>
}) {
  const result = await members
  return (
    <div>
      <label htmlFor="phase-owner">Owner (optional)</label>
      <select
        id="phase-owner"
        name="ownerUserId"
        className="bg-background block w-full rounded border p-2"
      >
        <option value="">Unassigned</option>
        {Object.entries(result.labels).map(([userId, label]) => (
          <option key={userId} value={userId}>
            {label}
          </option>
        ))}
      </select>
      {result.error ? (
        <AppError
          title="Phase owner options could not be loaded"
          error={result.error}
          variant="banner"
        />
      ) : null}
    </div>
  )
}
