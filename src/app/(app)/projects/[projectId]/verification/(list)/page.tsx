import type { Metadata } from 'next'

import { VerificationList } from '@/features/lists/verification-list'
import { serveListRows } from '@/features/lists/load-list'
import { loadProjectOfIssues } from '@/features/projects/issues/issue-list-data'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { projectMetadata } from '@/lib/metadata/record-titles'

type Props = {
  params: Promise<{ projectId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export function generateMetadata({ params }: Props): Promise<Metadata> {
  return projectMetadata(params, 'Verification')
}

export default async function ProjectVerificationPage({
  params,
  searchParams,
}: Props) {
  await requireAppAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  const project = await loadProjectOfIssues((await params).projectId)
  // The layout says why the project is not there.
  if (project.error) return null
  const { id } = project.data
  const served = await serveListRows('projects.verification', await searchParams, {
    project: id,
  })
  return <VerificationList served={served}  />
}
