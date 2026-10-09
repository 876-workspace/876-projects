import { Suspense } from 'react'
import { AppError } from '@876/ui/app-error'
import { PageBreadcrumb } from '@/components/page-breadcrumb'
import { PlanWorkForm } from '@/features/collaboration/components/plan-work-form'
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
}: {
  orgId: string
  projectId: string
  planRef: string
}) {
  const [plan, issues, phases] = await Promise.all([
    projects.plans.retrieve(orgId, projectId, planRef),
    projects.issues.list(orgId, { project: projectId, limit: 100 }),
    projects.milestones.list(orgId, projectId),
  ])
  if (plan.error) return <AppError error={plan.error} variant="banner" />
  if (issues.error) return <AppError error={issues.error} variant="banner" />
  if (phases.error) return <AppError error={phases.error} variant="banner" />
  return (
    <PlanWorkForm
      projectId={projectId}
      initialPlan={plan.data}
      issues={issues.data.data.map((issue) => ({
        id: issue.id,
        label: `${issue.identifier} · ${issue.title}`,
      }))}
      phases={phases.data.data.map((phase) => ({
        id: phase.id,
        label: phase.name,
      }))}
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
  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <PageBreadcrumb
        href={`/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planRef)}`}
        label="Plan"
        className="mb-6"
      />
      <h1 className="876-page-title mb-6">Create or link work</h1>
      <Suspense fallback={<div className="bg-muted h-40 animate-pulse" />}>
        <WorkData orgId={orgId} projectId={projectId} planRef={planRef} />
      </Suspense>
    </div>
  )
}
