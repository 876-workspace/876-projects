import { redirect } from 'next/navigation'
import {
  requireAppPermission,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { WorkspaceIdentityForm } from './workspace-identity-form.js'

export const metadata = { title: 'Workspace identity' }

export default async function WorkspaceIdentityPage() {
  await requireAppPermission('settings.edit')
  const { orgId, orgName } = await requireProjectsContext()
  const result = await projects.tenants.readWorkspaceIdentity(orgId)
  if (result.error) redirect('/unavailable')
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader>
        <PageTitle>Workspace identity</PageTitle>
        <PageDescription>
          Set how this workspace appears in 876 Projects.
        </PageDescription>
      </PageHeader>
      <WorkspaceIdentityForm
        initial={result.data?.identity ?? null}
        defaultName={orgName ?? ''}
      />
    </div>
  )
}
