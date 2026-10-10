import { PlanForm } from '@/features/collaboration/components/plan-form'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { PageBreadcrumb } from '@/components/page-breadcrumb'

export const metadata = { title: 'New plan' }
export default async function NewPlanPage({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId } = await params
  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <PageBreadcrumb
        href={`/projects/${encodeURIComponent(projectId)}/plans`}
        label="Plans"
        className="mb-6"
      />
      <h1 className="876-page-title mb-6">New plan</h1>
      <PlanForm
        projectId={projectId}
        draftScope={{
          tenantId: orgId,
          userId,
          projectId,
          pageId: null,
          kind: 'plan',
        }}
      />
    </div>
  )
}
