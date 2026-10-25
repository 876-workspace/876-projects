import { CatalogUsageData } from '@/features/delivery/components/catalog-usage'
import { Suspense } from 'react'
import Link from 'next/link'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { CatalogueRelationshipData } from '../../_components/catalog-relationship-detail.js'

export default async function CatalogueDetailPage({
  params,
}: {
  params: Promise<{ key: string }>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()
  const { key } = await params
  return (
    <div className="projects-page">
      <ProjectsPageHeader
        eyebrow={
          <Link href="/delivery/ai-catalog?tab=organizations">
            AI Runtime Catalogue
          </Link>
        }
        title={key}
      />
      <ProjectsCard>
        <Suspense fallback={<ProjectsSkeleton className="h-52" />}>
          <CatalogueRelationshipData
            orgId={orgId}
            entryKey={key}
            kind="organizations"
          />
        </Suspense>
      </ProjectsCard>
      <Suspense fallback={<ProjectsSkeleton className="h-24" />}>
        <CatalogUsageData orgId={orgId} kind="organization" entryKey={key} />
      </Suspense>
    </div>
  )
}
