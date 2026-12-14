import { notFound } from 'next/navigation'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import {
  Page,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { IssueIntakeForm } from './_components/issue-intake-form'

export const metadata = { title: 'Issue intake' }

export default async function IntakePage({
  params,
}: {
  params: Promise<{ formId: string }>
}) {
  await requireAppAccess({ module: 'issues', permission: 'issues.create' })
  const { orgId } = await requireProjectsContext()
  const { formId } = await params
  const result = await projects.issueIntake.retrieve(orgId, formId)
  if (result.error?.code === 'projects/issue-intake-form-not-found') notFound()
  if (!result.data)
    return (
      <Page>
        <Callout tone="negative" role="alert" label="Intake form unavailable">
          {result.error?.message ?? 'Try again later.'}
        </Callout>
      </Page>
    )
  return (
    <Page>
      <PageHeader>
        <PageTitle>{result.data.name}</PageTitle>
        {result.data.description ? (
          <PageDescription>{result.data.description}</PageDescription>
        ) : null}
      </PageHeader>
      <IssueIntakeForm form={result.data} />
    </Page>
  )
}
