import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { NewTaskListData } from '@/features/projects/components/new-task-list-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'New task list' }

type Props = { searchParams: Promise<{ project?: string }> }

export default async function NewTaskListPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { project } = await searchParams

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </p>
      <ProjectsPageHeader title="New task list" />
      <Suspense fallback={<ProjectsSkeleton className="h-96 max-w-3xl" />}>
        <NewTaskListData projectId={project} />
      </Suspense>
    </div>
  )
}
