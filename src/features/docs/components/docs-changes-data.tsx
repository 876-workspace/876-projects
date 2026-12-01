import Link from 'next/link'
import { projects } from '@/lib/clients/projects'
import { DocsChangesView } from './docs-changes'
import { Callout } from '@/design-system/data/callout'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

export async function DocsChangesData({
  orgId,
  projectId,
  entity,
  startingAfter,
}: {
  orgId: string
  projectId: string
  entity?: string
  startingAfter?: string
}) {
  const [result, applications] = await Promise.all([
    projects.docs.changes(orgId, projectId, {
      entity,
      limit: 10,
      startingAfter,
    }),
    projects.software.list(orgId, projectId, {
      kind: 'application',
      limit: 50,
    }),
  ])
  if (result.error)
    return (
      <Callout tone="negative" role="alert">
        {result.error.message}
      </Callout>
    )
  const base = `/projects/${encodeURIComponent(projectId)}/docs/changes`
  const filter = (key?: string) =>
    key ? `${base}?${new URLSearchParams({ entity: key })}` : base
  return (
    <div className="space-y-4">
      {applications.error || applications.data.data.length === 0 ? null : (
        <nav
          aria-label="Application"
          className="text-small flex flex-wrap gap-3"
        >
          <Link
            className={linkClass}
            href={filter()}
            aria-current={entity ? undefined : 'page'}
          >
            All
          </Link>
          {applications.data.data.map((application) => (
            <Link
              key={application.id}
              className={linkClass}
              href={filter(application.key)}
              aria-current={entity === application.key ? 'page' : undefined}
            >
              {application.name}
            </Link>
          ))}
        </nav>
      )}
      <DocsChangesView data={result.data} projectId={projectId} />
      {result.data.hasMore && result.data.nextCursor ? (
        <Link
          className={`${linkClass} text-small inline-block`}
          href={`${base}?${new URLSearchParams({ ...(entity ? { entity } : {}), starting_after: result.data.nextCursor })}`}
        >
          Next page
        </Link>
      ) : null}
    </div>
  )
}
