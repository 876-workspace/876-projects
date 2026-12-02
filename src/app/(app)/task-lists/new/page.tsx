import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { NewTaskListData } from '@/features/projects/components/new-task-list-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Skeleton } from '@/design-system/data/skeleton'

export const metadata: Metadata = { title: 'New task list' }

type Props = { searchParams: Promise<{ project?: string }> }

export default async function NewTaskListPage({ searchParams }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { project } = await searchParams

  return (
    <Page>
      <PageBack href="/projects" label="Projects" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href="/projects" className="hover:text-fg">
          Projects
        </Link>
      </p>
      <PageHeader>
        <PageTitle>New task list</PageTitle>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-96 max-w-3xl" />}>
        <NewTaskListData projectId={project} />
      </Suspense>
    </Page>
  )
}
