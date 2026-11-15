import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { projects } from '@/lib/clients/projects'

import { catalogHasPages, projectDocsBase } from '../docs-catalog.js'
import { loadDocsCatalog } from '../docs-unit-data.js'
import { DocsProjectBlock } from './docs-project-block.js'
import { DocsSearchForm } from './docs-shell.js'

/** The most Projects the hub lists. */
export const DOCS_HUB_PROJECT_LIMIT = 25

/**
 * The Docs hub body: one block per readable Project that has visible pages.
 * Search is per Project, so the box shows only when the reader has exactly one.
 */
export async function DocsHubData({ orgId }: { orgId: string }) {
  const list = await projects.projects.list(orgId, {
    limit: DOCS_HUB_PROJECT_LIMIT,
  })
  if (list.error || !list.data)
    return (
      <ProjectsNotice
        title="Docs are unavailable"
        description={list.error?.message ?? 'Please try again.'}
      />
    )
  const readable = list.data.data
  const catalogs = await Promise.all(
    readable.map((project) => loadDocsCatalog(orgId, project.id))
  )
  const blocks = catalogs.flatMap((result) =>
    !result.error && result.data && catalogHasPages(result.data)
      ? [result.data]
      : []
  )
  const only = readable.length === 1 ? readable[0] : undefined
  return (
    <>
      {only ? (
        <DocsSearchForm base={projectDocsBase(only.id)} query="" />
      ) : null}
      {blocks.length === 0 ? (
        <ProjectsEmptyState
          title="Nothing here yet."
          description="Docs build up as work is done on your projects."
        />
      ) : (
        <div className="flex flex-col gap-10">
          {blocks.map((catalog) => (
            <DocsProjectBlock
              key={catalog.project.id}
              catalog={catalog}
              base={projectDocsBase(catalog.project.id)}
              headingHref={projectDocsBase(catalog.project.id)}
            />
          ))}
        </div>
      )}
    </>
  )
}
