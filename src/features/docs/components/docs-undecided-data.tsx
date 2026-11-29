import Link from 'next/link'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { DocsUndecidedView } from './docs-undecided'

export async function DocsUndecidedData({
  orgId,
  projectId,
  startingAfter,
}: {
  orgId: string
  projectId: string
  startingAfter?: string
}) {
  const result = await projects.docs.undecided(orgId, projectId, {
    limit: 50,
    startingAfter,
  })
  if (result.error) return <ProjectsNotice title={result.error.message} />
  return (
    <div className="space-y-4">
      <DocsUndecidedView data={result.data} projectId={projectId} />
      {result.data.hasMore && result.data.nextCursor ? (
        <Link
          className="focus-visible:outline-info text-small inline-block rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
          href={`/projects/${encodeURIComponent(projectId)}/docs/undecided?${new URLSearchParams({ starting_after: result.data.nextCursor })}`}
        >
          Next page
        </Link>
      ) : null}
    </div>
  )
}
