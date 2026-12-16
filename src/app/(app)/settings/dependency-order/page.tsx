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
import { DependencyOrderPolicyForm } from './dependency-order-policy-form.js'

export const metadata = { title: 'Dependency order' }

export default async function DependencyOrderSettingsPage() {
  await requireAppPermission('settings.edit')
  const { orgId } = await requireProjectsContext()
  const result = await projects.tenants.readDependencyOrderPolicy(orgId)
  if (result.error?.code === 'projects/forbidden') redirect('/no-access')
  if (!result.data) redirect('/unavailable')
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader>
        <PageTitle>Dependency order</PageTitle>
        <PageDescription>
          Choose what happens when someone starts or completes a Work item
          before the Work items it depends on allow.
        </PageDescription>
      </PageHeader>
      <DependencyOrderPolicyForm initial={result.data.policy} />
    </div>
  )
}
