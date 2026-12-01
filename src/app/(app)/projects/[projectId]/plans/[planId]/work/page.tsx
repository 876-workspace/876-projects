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
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Callout } from '@/design-system/data/callout'
import { Skeleton } from '@/design-system/data/skeleton'
import { NativeSelect } from '@/design-system/forms/native-select'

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
      <Callout
        tone="negative"
        role="alert"
        label="The plan could not be loaded"
      >
        {plan.error.message}
      </Callout>
    )
  if (goals.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label={`${termLabel('goal', { plural: true })} could not be loaded`}
      >
        {goals.error.message}
      </Callout>
    )
  if (types.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Work item types could not be loaded"
      >
        {types.error.message}
      </Callout>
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
        <Suspense fallback={<Skeleton className="h-10" />}>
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
  const planHref = `/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}`
  return (
    <Page>
      <PageBack href={planHref} label="Plan" />
      <PageHeader>
        <p className="text-fg-muted text-caption font-medium max-md:hidden">
          <Link href={planHref} className="hover:text-fg">
            Plan
          </Link>
        </p>
        <PageTitle>Create or link work</PageTitle>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-40" />}>
        <WorkData
          orgId={orgId}
          projectId={projectId}
          planId={planId}
          memberLabels={memberLabels}
        />
      </Suspense>
    </Page>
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
      <label htmlFor="goal-owner" className="text-fg text-small font-medium">
        Owner (optional)
      </label>
      <NativeSelect id="goal-owner" name="ownerUserId" className="w-full">
        <option value="">Unassigned</option>
        {Object.entries(result.labels).map(([userId, label]) => (
          <option key={userId} value={userId}>
            {label}
          </option>
        ))}
      </NativeSelect>
      {result.error ? (
        <Callout
          tone="negative"
          role="alert"
          label={`${termLabel('goal')} owner options could not be loaded`}
        >
          {result.error.message}
        </Callout>
      ) : null}
    </div>
  )
}
