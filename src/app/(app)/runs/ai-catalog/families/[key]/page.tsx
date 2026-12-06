import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Skeleton } from '@/design-system/data/skeleton'
import { Page, PageBack } from '@/design-system/layout/page'
import { CatalogModelList } from '../../_components/catalog-model-list'

export const metadata: Metadata = { title: 'Model family' }

async function FamilyDetailData({
  orgId,
  familyKey,
}: {
  orgId: string
  familyKey: string
}) {
  const result = await projects.delivery.catalog.family(orgId, familyKey)
  if (result.error) {
    return (
      <Callout tone="negative" role="alert" label="Family unavailable">
        {result.error.message}
      </Callout>
    )
  }

  const { family, path, children, models } = result.data

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <nav
          aria-label="Family path"
          className="text-fg-muted flex flex-wrap items-center gap-1.5 text-xs"
        >
          {family.developerOrgKey ? (
            <>
              <Link
                href={`/runs/ai-catalog/developers/${encodeURIComponent(family.developerOrgKey)}`}
                className="text-fg font-medium underline-offset-4 hover:underline"
              >
                {family.developerOrgKey}
              </Link>
              <span aria-hidden="true">·</span>
            </>
          ) : null}
          {path.map((node, index) => (
            <span key={node.key} className="inline-flex items-center gap-1.5">
              {index > 0 ? <span aria-hidden="true">›</span> : null}
              <Link
                href={`/runs/ai-catalog/families/${encodeURIComponent(node.key)}`}
                className="hover:text-fg underline-offset-4 hover:underline"
              >
                {node.name}
              </Link>
            </span>
          ))}
        </nav>
        <h1 className="876-page-title text-fg">{family.name}</h1>
      </header>

      {children.length > 0 ? (
        <section aria-label="Sub-families">
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Sub-families
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="divide-divider flex flex-col divide-y text-sm">
                {children.map((child) => (
                  <li
                    key={child.key}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <Link
                      href={`/runs/ai-catalog/families/${encodeURIComponent(child.key)}`}
                      className="text-fg font-medium underline-offset-4 hover:underline"
                    >
                      {child.name}
                    </Link>
                    <span className="text-fg-muted text-xs tabular-nums">
                      {child.modelCount}{' '}
                      {child.modelCount === 1 ? 'model' : 'models'}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </section>
      ) : null}

      <section aria-label="Models">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Models
            </CardTitle>
          </CardHeader>
          <CardContent>
            <CatalogModelList
              items={models}
              emptyLabel="No models in this family."
            />
          </CardContent>
        </Card>
      </section>
    </div>
  )
}

export default async function AiCatalogFamilyPage({
  params,
}: {
  params: Promise<{ key: string }>
}) {
  await requireAppAccess({ module: 'delivery', permission: 'delivery.view' })
  const { orgId } = await requireProjectsContext()
  const { key } = await params
  const decodedKey = decodeURIComponent(key)
  if (!decodedKey.trim()) notFound()

  return (
    <Page>
      <PageBack href="/runs/ai-catalog" label="AI catalogue" />
      <Suspense fallback={<Skeleton className="h-64" />}>
        <FamilyDetailData orgId={orgId} familyKey={decodedKey} />
      </Suspense>
    </Page>
  )
}
