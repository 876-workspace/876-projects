import type { Metadata } from 'next'
import { nowUnixSeconds } from '@876/projects/shared/core/lib/timestamps'

import { canAccess } from '@/lib/auth/access-context'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import {
  Page,
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { CatalogNav } from '../_components/catalog-nav'
import { CatalogAdminPanel } from './_components/catalog-admin-panel'

export const metadata: Metadata = { title: 'Catalogue administration' }

function isForbiddenCode(code: string | undefined): boolean {
  return code === 'projects/forbidden' || code === 'projects/unauthorized'
}

export function CatalogAdminForbidden({ message }: { message?: string }) {
  return (
    <Callout
      tone="negative"
      role="alert"
      data-testid="catalog-admin-forbidden"
      label="You do not have access to catalogue administration"
    >
      {message ??
        'Managing the global catalogue needs the platform manage permission. Ask a platform operator for access.'}
    </Callout>
  )
}

export default async function AiCatalogAdminPage() {
  const access = await requireAppAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  const { orgId } = await requireProjectsContext()
  const canReview = canAccess(access, 'delivery.manage')
  const canPlatformManage = canAccess(access, 'projects.platform.manage')

  if (!canPlatformManage) {
    return (
      <Page>
        <PageBack href="/runs/ai-catalog" label="AI catalogue" />
        <PageHeader>
          <PageTitle>Catalogue administration</PageTitle>
        </PageHeader>
        <CatalogNav active="models" canReview={canReview} canAdmin={false} />
        <CatalogAdminForbidden />
      </Page>
    )
  }

  const [familiesRes, developersRes, syncStatusRes, syncRunsRes] =
    await Promise.all([
      projects.delivery.catalog.families(orgId),
      projects.delivery.catalog.developers(orgId),
      projects.delivery.catalog.syncStatus(orgId),
      projects.aiCatalogAdmin.syncRuns({ limit: 20 }),
    ])

  if (syncRunsRes.error && isForbiddenCode(syncRunsRes.error.code)) {
    return (
      <Page>
        <PageBack href="/runs/ai-catalog" label="AI catalogue" />
        <PageHeader>
          <PageTitle>Catalogue administration</PageTitle>
        </PageHeader>
        <CatalogNav active="models" canReview={canReview} canAdmin={false} />
        <CatalogAdminForbidden message={syncRunsRes.error.message} />
      </Page>
    )
  }

  return (
    <Page>
      <PageBack href="/runs/ai-catalog" label="AI catalogue" />
      <PageHeader>
        <PageTitle>Catalogue administration</PageTitle>
        <PageDescription>
          Manage global model families, manual model overrides, and upstream
          catalogue syncs.
        </PageDescription>
      </PageHeader>

      <CatalogNav active="admin" canReview={canReview} canAdmin />

      {familiesRes.error || syncStatusRes.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Catalogue administration data unavailable"
        >
          {familiesRes.error?.message ?? syncStatusRes.error?.message}
        </Callout>
      ) : (
        <CatalogAdminPanel
          initialFamilies={familiesRes.data.data}
          developers={developersRes.error ? [] : developersRes.data.data}
          initialSources={syncStatusRes.data.sources}
          initialRuns={
            syncRunsRes.error ? syncStatusRes.data.runs : syncRunsRes.data.data
          }
          nowSeconds={nowUnixSeconds()}
        />
      )}
    </Page>
  )
}
