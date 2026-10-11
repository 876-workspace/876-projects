import Link from 'next/link'
import type { Metadata } from 'next'

import { NewProjectForm } from '@/features/projects/components/new-project-form'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

export const metadata: Metadata = { title: 'New project' }

export default async function NewProjectPage() {
  await requireAppAccess({ module: 'projects', permission: 'projects.create' })
  const { orgId } = await requireProjectsContext()
  const [layoutResult, fieldResult] = await Promise.all([
    projects.layouts.resolve(orgId, { entity: 'project' }),
    projects.projectCustomFields.list(orgId),
  ])
  const loadError = layoutResult.error ?? fieldResult.error

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </p>
      <ProjectsPageHeader title="New project" />
      {loadError ? (
        <ProjectsNotice
          title="Some project form data could not be loaded"
          description={loadError.message}
        />
      ) : null}
      <NewProjectForm
        layout={layoutResult.data ?? null}
        customFields={fieldResult.data?.data ?? []}
      />
    </div>
  )
}
