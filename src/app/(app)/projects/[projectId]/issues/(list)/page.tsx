import {
  loadProjectOfIssues,
  newIssueActions,
  serveIssueRows,
} from '@/features/projects/issues/issue-list-data'
import { issueListPath } from '@/features/projects/issues/issue-links'
import { IssuesSection } from '@/features/projects/issues/issues-section'
import { requireAppAccess } from '@/lib/auth/require-projects-context'

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function ProjectIssuesPage({
  params,
  searchParams,
}: Props) {
  const access = await requireAppAccess({
    module: 'issues',
    permission: 'issues.view',
  })
  const project = await loadProjectOfIssues((await params).projectId)
  // The layout says why the project is not there.
  if (project.error) return null
  const scope = { project: project.data.id }
  const served = await serveIssueRows({
    kind: 'issues',
    scope,
    searchParams: await searchParams,
  })
  const { newIssueHref, actions } = newIssueActions(access, project.data.id)
  return (
    <IssuesSection
      manageHref={`${issueListPath(scope)}/views`}
      served={served}
      newIssueHref={newIssueHref}
      actions={[
        ...actions,
        {
          id: 'issues.task-lists',
          kind: 'link',
          href: `${issueListPath(scope)}/task-lists`,
          label: 'Task lists',
          placement: 'secondary',
        },
      ]}
    />
  )
}
