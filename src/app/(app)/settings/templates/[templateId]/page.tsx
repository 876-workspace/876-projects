import Link from 'next/link'
import type { Metadata } from 'next'
import { Suspense } from 'react'

import { TemplateDetailData } from '@/features/templates/components/template-detail-data'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'

export const metadata: Metadata = { title: 'Template' }

type Props = {
  params: Promise<{ templateId: string }>
  searchParams: Promise<{ start?: string }>
}

export default async function TemplateDetailPage({
  params,
  searchParams,
}: Props) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId } = await requireProjectsContext()
  const { templateId } = await params
  const { start } = await searchParams

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p className="projects-eyebrow">
        <Link href="/settings/templates" className="hover:text-fg">
          Templates
        </Link>
      </p>
      <Suspense fallback={<ProjectsSkeleton className="h-96" />}>
        <TemplateDetailData
          orgId={orgId}
          templateId={decodeURIComponent(templateId)}
          start={start}
        />
      </Suspense>
    </div>
  )
}
