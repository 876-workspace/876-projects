import { notFound, redirect } from 'next/navigation'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  Page,
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { CustomIntakeSettings } from './custom-intake-settings.js'

export const metadata = { title: 'Record intake form' }

export default async function IntakeSettingsPage({
  params,
}: {
  params: Promise<{ moduleId: string }>
}) {
  await requireAppAccess({ module: 'custom-data', permission: 'settings.edit' })
  const { orgId } = await requireProjectsContext()
  const { moduleId } = await params
  const result = await projects.customModules.retrieveIntakeFormSettings(
    orgId,
    moduleId
  )
  if (result.error?.code === 'projects/custom-module-not-found') notFound()
  if (result.error?.code === 'projects/forbidden') redirect('/no-access')
  if (!result.data) redirect('/unavailable')
  return (
    <Page>
      <PageBack
        href={`/settings/custom-modules/${encodeURIComponent(moduleId)}`}
        label="Custom module"
      />
      <PageHeader>
        <PageTitle>Record intake form</PageTitle>
        <PageDescription>
          Generate a shareable form from the module’s current properties. Each
          response creates one record in this collection.
        </PageDescription>
      </PageHeader>
      <CustomIntakeSettings moduleId={moduleId} initial={result.data.form} />
    </Page>
  )
}
