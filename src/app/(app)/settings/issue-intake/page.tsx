import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { IssueIntakeManager } from './_components/issue-intake-manager'

export const metadata = { title: 'Issue intake forms' }

export default async function IssueIntakeSettingsPage() {
  await requireAppAccess({ module: 'issues', permission: 'settings.edit' })
  const { orgId } = await requireProjectsContext()
  const result = await projects.issueIntake.list(orgId)
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader>
        <PageTitle>Issue intake forms</PageTitle>
        <PageDescription>
          Share a workspace link that sends requests to the Triage project.
        </PageDescription>
      </PageHeader>
      {result.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Issue intake forms could not be loaded"
        >
          {result.error.message}
        </Callout>
      ) : (
        <IssueIntakeManager initial={result.data ?? []} />
      )}
    </div>
  )
}
