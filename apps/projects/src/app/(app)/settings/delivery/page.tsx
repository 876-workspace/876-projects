import { AppError } from '@876/ui/app-error'
import { Suspense } from 'react'

import { PageBreadcrumb } from '@/components/page-breadcrumb'
import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

import { DeliveryCatalog } from './_components/delivery-catalog'
import { DeliveryModuleToggle } from './_components/delivery-module-toggle'

export const metadata = { title: 'Delivery' }

export default async function DeliverySettingsPage() {
  const access = await requireAppAccess({
    module: 'projects',
    permission: 'delivery.view',
  })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="px-4 pt-5 pb-8 sm:px-6 lg:px-8">
      <PageBreadcrumb href="/settings" label="Settings" className="mb-4" />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="876-page-title">Delivery</h1>
        <Suspense fallback={null}>
          <ModuleState
            orgId={orgId}
            canManage={canAccess(access, 'delivery.manage')}
          />
        </Suspense>
      </div>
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
      <AppError
        title="Delivery status could not be loaded"
        error={result.error}
        variant="banner"
      />
    )

  return (
    <DeliveryModuleToggle
      enabled={result.data.isEnabled}
      canManage={canManage}
    />
  )
}
