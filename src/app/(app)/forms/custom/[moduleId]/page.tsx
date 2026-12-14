import { notFound, redirect } from 'next/navigation'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  Page,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { CustomIntakeForm } from './custom-intake-form.js'

export const metadata = { title: 'Record form' }

export default async function CustomRecordFormPage({
  params,
}: {
  params: Promise<{ moduleId: string }>
}) {
  await requireAppAccess({ module: 'custom-data', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()
  const { moduleId } = await params
  const result = await projects.customModules.retrieveIntakeForm(
    orgId,
    moduleId
  )
  if (result.error?.code === 'projects/custom-module-not-found') notFound()
  if (result.error?.code === 'projects/forbidden') redirect('/no-access')
  if (!result.data) redirect('/unavailable')
  const { form } = result.data
  return (
    <Page>
      <PageHeader>
        <PageTitle>{form.heading}</PageTitle>
        {form.instructions && (
          <PageDescription>{form.instructions}</PageDescription>
        )}
      </PageHeader>
      <CustomIntakeForm intake={result.data} />
    </Page>
  )
}
