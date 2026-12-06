import Link from 'next/link'
import { ChevronRightIcon } from '@/components/ui/icons'

import { projectName } from '@/lib/metadata/record-titles'

/**
 * "Projects › Triage" above every project section. Names the project the
 * person is in (linking back to its overview) instead of a bare "Projects"
 * link, and never shows the route's project ID. Shares the request-cached
 * lookup with the page title, so it adds no fetch.
 */
export async function ProjectBreadcrumb({
  projectId,
  section,
}: {
  projectId: string
  /** A parent section inside the project (Posts, Plans, Docs). */
  section?: { label: string; href: string }
}) {
  const name = await projectName(projectId)
  return (
    <nav
      aria-label="Breadcrumb"
      className="text-fg-muted text-small hidden items-center gap-1.5 md:flex"
    >
      <Link href="/projects" className="hover:text-fg">
        Projects
      </Link>
      <ChevronRightIcon
        aria-hidden="true"
        className="size-3 shrink-0 opacity-70"
      />
      <Link
        href={`/projects/${encodeURIComponent(projectId)}`}
        className="truncate"
      >
        {name ?? 'Project'}
      </Link>
      {section ? (
        <>
          <ChevronRightIcon
            aria-hidden="true"
            className="size-3 shrink-0 opacity-70"
          />
          <Link href={section.href} className="truncate">
            {section.label}
          </Link>
        </>
      ) : null}
    </nav>
  )
}
