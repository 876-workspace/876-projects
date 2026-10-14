import type { Metadata } from 'next'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { LiveDeliveryPage } from '@/features/live/components/live-delivery-page'
import { isLiveDeliveryEnabled } from '@/lib/features'
import { notFound } from 'next/navigation'

export const metadata: Metadata = { title: 'Live delivery' }
function serverTime() {
  return Math.floor(Date.now() / 1000)
}
export default async function Page() {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId, userId } = await requireProjectsContext()
  if (!(await isLiveDeliveryEnabled(userId, orgId))) notFound()
  const result = await projects.delivery.active.scopes(orgId, {
    limit: 100,
    includeAttention: true,
    liveDelivery: true,
  })
  return (
    <div className="projects-page pb-[calc(env(safe-area-inset-bottom)+8rem)]">
      <ProjectsPageHeader
        title="Live delivery"
        description="Delivery results, observed execution and work that needs attention."
      />
      {result.error ? (
        <ProjectsNotice
          title="Delivery could not be loaded"
          description={result.error.message}
        />
      ) : null}
      <LiveDeliveryPage
        initialScopes={result.data?.data ?? []}
        generatedAt={
          result.data ? (result.data.generatedAt ?? serverTime()) : null
        }
        initialStatus={result.error || !result.data ? 'error' : 'ok'}
      />
    </div>
  )
}
