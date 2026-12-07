import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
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

export const metadata: Metadata = { title: 'Catalogue developer' }

async function DeveloperDetailData({
  orgId,
  developerKey,
}: {
  orgId: string
  developerKey: string
}) {
  const [developerResult, modelsResult] = await Promise.all([
    projects.delivery.catalog.developer(orgId, developerKey),
    projects.delivery.catalog.search(orgId, {
      developer: developerKey,
      limit: 50,
    }),
  ])

  if (developerResult.error) {
    return (
      <Callout tone="negative" role="alert" label="Developer unavailable">
        {developerResult.error.message}
      </Callout>
    )
  }

  const { developer, families, providers } = developerResult.data
  const models = modelsResult.error ? [] : modelsResult.data.data

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <AiBrandIcon
            iconKey={developer.logoKey}
            name={developer.name}
            size={24}
          />
          <h1 className="876-page-title text-fg">{developer.name}</h1>
        </div>
        <div className="text-fg-muted flex flex-wrap items-center gap-3 text-xs">
          <code className="font-mono">{developer.key}</code>
          {developer.websiteUrl ? (
            <a
              href={developer.websiteUrl}
              target="_blank"
              rel="noreferrer"
              className="text-accent-fg underline-offset-4 hover:underline"
            >
              Website
            </a>
          ) : null}
          {developer.documentationUrl ? (
            <a
              href={developer.documentationUrl}
              target="_blank"
              rel="noreferrer"
              className="text-accent-fg underline-offset-4 hover:underline"
            >
              Documentation
            </a>
          ) : null}
        </div>
      </header>

      {families.length > 0 ? (
        <section aria-label="Model families">
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Model families
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="divide-divider flex flex-col divide-y text-sm">
                {families.map((family) => (
                  <li key={family.key} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-3">
                      <Link
                        href={`/runs/ai-catalog/families/${encodeURIComponent(family.key)}`}
                        className="text-fg font-medium underline-offset-4 hover:underline"
                      >
                        {family.name}
                      </Link>
                      <span className="text-fg-muted text-xs tabular-nums">
                        {family.modelCount}{' '}
                        {family.modelCount === 1 ? 'model' : 'models'}
                      </span>
                    </div>
                    {family.children.length > 0 ? (
                      <ul className="border-line mt-2 flex flex-col gap-1 border-l pl-4 text-xs">
                        {family.children.map((child) => (
                          <li
                            key={child.key}
                            className="flex items-center justify-between gap-3 py-0.5"
                          >
                            <Link
                              href={`/runs/ai-catalog/families/${encodeURIComponent(child.key)}`}
                              className="text-fg hover:underline underline-offset-4"
                            >
                              {child.name}
                            </Link>
                            <span className="text-fg-muted tabular-nums">
                              {child.modelCount}{' '}
                              {child.modelCount === 1 ? 'model' : 'models'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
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
            {modelsResult.error ? (
              <Callout tone="negative" role="alert" label="Models unavailable">
                {modelsResult.error.message}
              </Callout>
            ) : (
              <CatalogModelList
                items={models}
                developerLogoKey={developer.logoKey}
                showDeveloper={false}
                emptyLabel="No models recorded for this developer."
              />
            )}
          </CardContent>
        </Card>
      </section>

      {providers.length > 0 ? (
        <section aria-label="Providers">
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Providers
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="divide-divider flex flex-col divide-y text-sm">
                {providers.map((provider) => (
                  <li
                    key={provider.id}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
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
                    <code className="text-fg-muted font-mono text-xs">
                      {provider.key}
                    </code>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </section>
      ) : null}
    </div>
  )
}

export default async function AiCatalogDeveloperPage({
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
        <DeveloperDetailData orgId={orgId} developerKey={decodedKey} />
      </Suspense>
    </Page>
  )
}
