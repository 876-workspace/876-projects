import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { EditTaskListData } from '@/features/projects/components/edit-task-list-data'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

type Props = { params: Promise<{ taskListId: string }> }

export const metadata: Metadata = { title: 'Edit task list' }

export default async function EditTaskListPage({ params }: Props) {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  const { orgId, userId } = await requireProjectsContext()
  const { taskListId } = await params

  return (
    <div className="projects-page">
      <p className="projects-eyebrow">
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </p>
      <ProjectsPageHeader title="Edit task list" />
      <Suspense fallback={<ProjectsSkeleton className="h-96 max-w-3xl" />}>
        <EditTaskListData
          orgId={orgId}
          userId={userId}
          taskListId={taskListId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </div>
  )
}
