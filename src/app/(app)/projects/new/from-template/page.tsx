import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { FromTemplateData } from '@/features/templates/components/from-template-data'
import type { FromTemplateSearch } from '@/types/templates'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'New project from template' }

type Props = { searchParams: Promise<FromTemplateSearch> }

export default async function NewProjectFromTemplatePage({
  searchParams,
}: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()
  const search = await searchParams

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </p>
      <ProjectsPageHeader title="New project from template" />
      <Suspense fallback={<ProjectsSkeleton className="h-96 max-w-3xl" />}>
        <FromTemplateData orgId={orgId} search={search} />
      </Suspense>
    </div>
  )
}
