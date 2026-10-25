import { Suspense } from 'react'

import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { DeliveryCatalog } from './_components/delivery-catalog.js'
import { DeliveryModuleToggle } from './_components/delivery-module-toggle.js'

export const metadata = { title: 'Delivery' }

export default async function DeliverySettingsPage() {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <ProjectsPageHeader
        title="Delivery"
        description="Orchestration providers and module state."
        actions={
          <Suspense fallback={null}>
            <ModuleState
              orgId={orgId}
              canManage={canAccess(access, 'delivery.manage')}
            />
          </Suspense>
        }
      />
      <DeliveryCatalog />
    </div>
  )
}

async function ModuleState({
  orgId,
  canManage,
}: {
  orgId: string
  canManage: boolean
}) {
  const result = await projects.delivery.moduleState.retrieve(orgId)
  if (result.error)
    return (
      <ProjectsNotice
        title="Delivery status could not be loaded"
        description={result.error.message}
      />
    )

  return (
    <DeliveryModuleToggle
      enabled={result.data.isEnabled}
      canManage={canManage}
    />
  )
}
