import Link from 'next/link'
import type { Metadata } from 'next'
import { projectMetadata } from '@/lib/metadata/record-titles'
import { Suspense } from 'react'

import { CloneProjectData } from '@/features/templates/components/clone-project-data'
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

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>
}): Promise<Metadata> {
  return projectMetadata(params, 'Clone')
}

type Props = { params: Promise<{ projectId: string }> }

export default async function CloneProjectPage({ params }: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.edit' })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params
  const projectHref = `/projects/${encodeURIComponent(projectId)}`

  return (
    <Page>
      <PageBack href={projectHref} label="Project" />
      <p className="text-fg-muted text-caption font-medium max-md:hidden">
        <Link href={projectHref} className="hover:text-fg">
          Project
        </Link>
      </p>
      <PageHeader>
        <PageTitle>Clone project</PageTitle>
      </PageHeader>
      <Suspense fallback={<Skeleton className="h-96 max-w-3xl" />}>
        <CloneProjectData
          orgId={orgId}
          projectId={decodeURIComponent(projectId)}
        />
      </Suspense>
    </Page>
  )
}
