import type { Metadata } from 'next'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { GlossaryView } from '@/features/glossary/glossary-view'
import { Callout } from '@/design-system/data/callout'

export async function generateMetadata(): Promise<Metadata> {
  return { title: 'Glossary' }
}

export default async function SharedGlossaryPage() {
  await requireAppAccess({
    module: 'documentation',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()

  const [termsResult, projectsResult] = await Promise.all([
    projects.knowledge.glossaryTerms.list(orgId, { shared: true, limit: 50 }),
    projects.projects.list(orgId, { limit: 100 }).catch(() => null),
  ])

  if (termsResult.error || !termsResult.data) {
    return (
      <div className="projects-page">
        <ProjectsPageHeader title="Glossary" />
        <div className="mt-4">
          <Callout
            tone="negative"
            role="alert"
            label="Glossary could not be loaded"
          >
            {termsResult.error?.message ?? 'Please try again.'}
          </Callout>
        </div>
      </div>
    )
  }

  const projectLabels: Record<string, string> = {}
  for (const item of projectsResult?.data?.data ?? []) {
    projectLabels[item.id] = item.name
  }

  return (
    <div className="projects-page">
      <ProjectsPageHeader title="Shared glossary" />
      <div className="mt-4">
        <GlossaryView
          terms={termsResult.data.data}
          initialHasMore={termsResult.data.has_more}
          fetchParams={{ shared: true }}
          projectLabels={projectLabels}
          docsHref="/docs"
        />
      </div>
    </div>
  )
}
