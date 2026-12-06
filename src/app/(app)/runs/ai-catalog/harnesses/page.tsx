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
import { Badge } from '@/design-system/primitives/badge'
import { CatalogNav } from '../_components/catalog-nav'

export const metadata: Metadata = { title: 'AI harnesses' }

async function HarnessesListData({ orgId }: { orgId: string }) {
  const result = await projects.delivery.catalog.harnesses(orgId, {
    limit: 100,
  })
  if (result.error) {
    return (
      <Callout tone="negative" role="alert" label="Harnesses unavailable">
        {result.error.message}
      </Callout>
    )
  }

  const harnesses = result.data.data
  if (harnesses.length === 0) {
    return <p className="text-fg-muted text-small py-4">No harnesses recorded.</p>
  }

  return (
    <div className="min-w-0">
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-line text-fg-muted border-b text-xs font-medium">
              <th className="py-2 pr-4 font-medium">Harness</th>
              <th className="py-2 pr-4 font-medium">Kind</th>
              <th className="py-2 pr-4 font-medium">Status</th>
              <th className="py-2 pr-4 font-medium">Open source</th>
              <th className="py-2 font-medium">Key</th>
            </tr>
          </thead>
          <tbody className="divide-divider divide-y">
            {harnesses.map((harness) => (
              <tr key={harness.id} className="align-middle">
                <td className="py-2.5 pr-4">
                  <Link
                    href={`/runs/ai-catalog/harnesses/${encodeURIComponent(harness.key)}`}
                    className="text-fg inline-flex items-center gap-2 font-medium underline-offset-4 hover:underline"
                  >
                    <AiBrandIcon
                      iconKey={harness.iconKey}
                      name={harness.name}
                      size={16}
                    />
                    <span>{harness.name}</span>
                  </Link>
                </td>
                <td className="text-fg-muted py-2.5 pr-4 text-xs">
                  {harness.kind ?? '—'}
                </td>
                <td className="py-2.5 pr-4">
                  {harness.status ? (
                    <Badge
                      variant="pill"
                      tone={harness.status === 'active' ? 'positive' : 'neutral'}
                    >
                      {harness.status}
                    </Badge>
                  ) : (
                    <span className="text-fg-muted text-xs">—</span>
                  )}
                </td>
                <td className="text-fg-muted py-2.5 pr-4 text-xs">
                  {harness.openSource === null ||
                  harness.openSource === undefined
                    ? '—'
                    : harness.openSource
                      ? 'Yes'
                      : 'No'}
                </td>
                <td className="text-fg-muted py-2.5 font-mono text-xs">
                  {harness.key}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-divider flex flex-col divide-y md:hidden">
        {harnesses.map((harness) => (
          <li key={harness.id} className="flex flex-col gap-1.5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link
                href={`/runs/ai-catalog/harnesses/${encodeURIComponent(harness.key)}`}
                className="text-fg inline-flex items-center gap-2 text-sm font-medium underline-offset-4 hover:underline"
              >
                <AiBrandIcon
                  iconKey={harness.iconKey}
                  name={harness.name}
                  size={16}
                />
                <span>{harness.name}</span>
              </Link>
              {harness.status ? (
                <Badge
                  variant="pill"
                  tone={harness.status === 'active' ? 'positive' : 'neutral'}
                >
                  {harness.status}
                </Badge>
              ) : null}
            </div>
            <div className="text-fg-muted flex flex-wrap gap-2 text-xs">
              <span>{harness.kind ?? '—'}</span>
              <span>·</span>
              <code className="font-mono">{harness.key}</code>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default async function AiCatalogHarnessesPage() {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()

  return (
    <Page>
      <PageBack href="/runs" label="Runs" />
      <PageHeader>
        <PageTitle>AI catalogue</PageTitle>
      </PageHeader>
      <CatalogNav active="harnesses" />
      <Card>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-48" />}>
            <HarnessesListData orgId={orgId} />
          </Suspense>
        </CardContent>
      </Card>
    </Page>
  )
}
