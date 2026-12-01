import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { EditTaskListData } from '@/features/projects/components/edit-task-list-data'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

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
    <Page>
      <PageBack href="/projects" label="Projects" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </p>
      <PageHeader>
        <PageTitle>Edit task list</PageTitle>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-96 max-w-3xl" />}>
        <EditTaskListData
          orgId={orgId}
          userId={userId}
          taskListId={taskListId}
          canEdit={canAccess(access, 'projects.edit')}
        />
      </Suspense>
    </Page>
  )
}
