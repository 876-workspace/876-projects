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
import { ExportPolicyForm } from './export-policy-form.js'

export const metadata = { title: 'Data exports' }

export default async function WorkspaceExportsPage() {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const result = await projects.tenants.readExportPolicy(orgId)
  if (result.error?.code === 'projects/forbidden') redirect('/no-access')
  if (!result.data) redirect('/unavailable')
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader>
        <PageTitle>Data exports</PageTitle>
        <PageDescription>
          Control who can use the built-in Projects data exports.
        </PageDescription>
      </PageHeader>
      <ExportPolicyForm initial={result.data.policy} />
    </div>
  )
}
