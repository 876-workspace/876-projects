import type { Metadata } from 'next'
import Link from 'next/link'
import { Suspense } from 'react'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { Skeleton } from '@/design-system/data/skeleton'
import {
  Page,
  PageBack,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { CatalogNav } from '../_components/catalog-nav'

export const metadata: Metadata = { title: 'AI providers' }

async function ProvidersListData({ orgId }: { orgId: string }) {
  const result = await projects.delivery.catalog.providers(orgId, {
    limit: 100,
  })
  if (result.error) {
    return (
      <Callout tone="negative" role="alert" label="Providers unavailable">
        {result.error.message}
      </Callout>
    )
  }

  const providers = result.data.data
  if (providers.length === 0) {
    return <p className="text-fg-muted text-small py-4">No providers recorded.</p>
  }

  return (
    <div className="min-w-0">
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-line text-fg-muted border-b text-xs font-medium">
              <th className="py-2 pr-4 font-medium">Provider</th>
              <th className="py-2 pr-4 font-medium">Developer</th>
              <th className="py-2 font-medium">Key</th>
            </tr>
          </thead>
          <tbody className="divide-divider divide-y">
            {providers.map((provider) => (
              <tr key={provider.id} className="align-middle">
                <td className="py-2.5 pr-4">
                  <Link
                    href={`/runs/ai-catalog/providers/${encodeURIComponent(provider.key)}`}
                    className="text-fg inline-flex items-center gap-2 font-medium underline-offset-4 hover:underline"
                  >
                    <AiBrandIcon
                      iconKey={provider.iconKey}
                      name={provider.name}
                      size={16}
                    />
                    <span>{provider.name}</span>
                  </Link>
                </td>
                <td className="py-2.5 pr-4 text-xs">
                  {provider.organizationKey ? (
                    <Link
                      href={`/runs/ai-catalog/developers/${encodeURIComponent(provider.organizationKey)}`}
                      className="text-fg hover:underline underline-offset-4"
                    >
                      {provider.organizationKey}
                    </Link>
                  ) : (
                    <span className="text-fg-muted">—</span>
                  )}
                </td>
                <td className="text-fg-muted py-2.5 font-mono text-xs">
                  {provider.key}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-divider flex flex-col divide-y md:hidden">
        {providers.map((provider) => (
          <li key={provider.id} className="flex flex-col gap-1 py-3">
            <Link
              href={`/runs/ai-catalog/providers/${encodeURIComponent(provider.key)}`}
              className="text-fg inline-flex items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
            >
              <AiBrandIcon
                iconKey={provider.iconKey}
                name={provider.name}
                size={16}
              />
              <span>{provider.name}</span>
            </Link>
            <div className="text-fg-muted flex flex-wrap gap-2 text-xs">
              <code className="font-mono">{provider.key}</code>
              {provider.organizationKey ? (
                <>
                  <span>·</span>
                  <Link
                    href={`/runs/ai-catalog/developers/${encodeURIComponent(provider.organizationKey)}`}
                    className="hover:text-fg underline-offset-4 hover:underline"
                  >
                    {provider.organizationKey}
                  </Link>
                </>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default async function AiCatalogProvidersPage() {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()

  return (
    <Page>
      <PageBack href="/runs" label="Runs" />
      <PageHeader>
        <PageTitle>AI catalogue</PageTitle>
      </PageHeader>
      <CatalogNav active="providers" />
      <Card>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-48" />}>
            <ProvidersListData orgId={orgId} />
          </Suspense>
        </CardContent>
      </Card>
    </Page>
  )
}
