import Link from 'next/link'
import { Suspense } from 'react'
import { canAccess } from '@/lib/auth/access-context'
import { DocsModeToggle } from '@/features/docs/components/docs-mode-toggle'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectTabs } from '../_components/project-tabs'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import {
  DocsShell,
  DocsSearchForm,
} from '@/features/docs/components/docs-shell'
import {
  DocsNavData,
  DocsHomeData,
  DocsSearchResults,
} from '@/features/docs/components/docs-data'

export const metadata = { title: 'Docs' }

export default async function DocsIndexPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>
  searchParams: Promise<{ q?: string }>
}) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { projectId } = await params
  const { q } = await searchParams
  const base = `/projects/${encodeURIComponent(projectId)}/docs`
  const query = (q ?? '').trim()

  if (query.length === 0) {
    return (
      <div className="projects-page flex flex-col gap-5">
        <p className="projects-eyebrow">
          <Link href="/projects" className="hover:text-fg">
            Projects
          </Link>
        </p>
        <ProjectTabs projectId={projectId} />
        <DocsModeToggle
          base={base}
          userId={userId}
          canMaintain={canAccess(access, 'docs.maintain')}
        />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h1 className="text-fg text-[22px] font-semibold tracking-tight">
            Docs
          </h1>
          <DocsSearchForm base={base} query="" />
        </div>
        <DocsShell
          nav={
            <Suspense fallback={<ProjectsSkeleton className="h-40" />}>
              <DocsNavData orgId={orgId} projectId={projectId} base={base} />
            </Suspense>
          }
        >
          <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
            <DocsHomeData
              orgId={orgId}
              projectId={projectId}
              base={base}
              canMaintain={canAccess(access, 'docs.maintain')}
            />
          </Suspense>
        </DocsShell>
      </div>
    )
  }

  return (
    <div className="projects-page flex flex-col gap-5">
      <p className="projects-eyebrow">
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </p>
      <ProjectTabs projectId={projectId} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-fg text-[22px] font-semibold tracking-tight">
          Docs
        </h1>
        <DocsSearchForm base={base} query={query} />
      </div>
      <DocsShell
        nav={
          <Suspense fallback={<ProjectsSkeleton className="h-40" />}>
            <DocsNavData orgId={orgId} projectId={projectId} base={base} />
          </Suspense>
        }
      >
        <h2 className="text-fg text-[17px] font-semibold tracking-tight">
          Results for “{query}”
        </h2>
        <div className="mt-4">
          <Suspense fallback={<ProjectsSkeleton className="h-32" />}>
            <DocsSearchResults
              orgId={orgId}
              projectId={projectId}
              base={base}
              query={query}
            />
          </Suspense>
        </div>
      </DocsShell>
    </div>
  )
}
