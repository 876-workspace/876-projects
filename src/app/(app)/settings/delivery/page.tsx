import { Suspense } from 'react'

import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'

import { DeliveryCatalog } from './_components/delivery-catalog.js'
import { DeliveryModuleToggle } from './_components/delivery-module-toggle.js'
import { Callout } from '@/design-system/data/callout'

export const metadata = { title: 'Runs' }

export default async function DeliverySettingsPage() {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  const { orgId } = await requireProjectsContext()

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader
        actions={
          <Suspense fallback={null}>
            <ModuleState
              orgId={orgId}
              canManage={canAccess(access, 'delivery.manage')}
            />
          </Suspense>
        }
      >
        <PageTitle>Runs</PageTitle>
        <PageDescription>
          Orchestration providers and module state.
        </PageDescription>
      </PageHeader>
      <Suspense fallback={null}>
        <DeliveryCatalogData orgId={orgId} />
      </Suspense>
    </div>
  )
}

async function DeliveryCatalogData({ orgId }: { orgId: string }) {
  const [providers, harnesses, models, routes, harnessRoutes] =
    await Promise.all([
      projects.delivery.catalog.providers(orgId, { limit: 200 }),
      projects.delivery.catalog.harnesses(orgId, { limit: 200 }),
      projects.delivery.catalog.models(orgId, { limit: 200 }),
      projects.delivery.catalog.routes(orgId, { limit: 200 }),
      projects.delivery.catalog.harnessRoutes(orgId),
    ])

  if (
    providers.error ||
    harnesses.error ||
    models.error ||
    routes.error ||
    harnessRoutes.error
  ) {
    const firstError =
      providers.error ??
      harnesses.error ??
      models.error ??
      routes.error ??
      harnessRoutes.error
    return (
      <Callout
        tone="negative"
        role="alert"
        label="AI runtime catalogue could not be loaded"
      >
        {firstError?.message}
      </Callout>
    )
  }

  return (
    <DeliveryCatalog
      providers={providers.data.data}
      harnesses={harnesses.data.data}
      models={models.data.data}
      routes={routes.data.data}
      harnessRoutes={harnessRoutes.data.data}
    />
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
      <Callout
        tone="negative"
        role="alert"
        label="Run status could not be loaded"
      >
        {result.error.message}
      </Callout>
    )

  return (
    <DeliveryModuleToggle
      enabled={result.data.isEnabled}
      canManage={canManage}
    />
  )
}
