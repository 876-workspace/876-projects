import type { ReactNode } from 'react'
import Link from 'next/link'

import type {
  AiHarness,
  AiHarnessRoute,
  AiModel,
  AiProvider,
  AiRoute,
} from '@876/projects/contracts'
import { resolveBrandIcon } from '@876/projects/shared/ai-branding/index'

import { AiBrandIcon as AiMark } from '../../../../../ai/branding/react/ai-brand-icon.js'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'

export type DeliveryCatalogProps = {
  providers: readonly Pick<AiProvider, 'key' | 'name' | 'iconKey'>[]
  harnesses: readonly Pick<AiHarness, 'key' | 'name' | 'iconKey'>[]
  models: readonly Pick<AiModel, 'key' | 'name' | 'providerKey' | 'iconKey'>[]
  routes: readonly Pick<AiRoute, 'key' | 'name'>[]
  harnessRoutes: readonly Pick<AiHarnessRoute, 'harnessKey' | 'routeKey'>[]
}

function CatalogSection({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{children}</ul>
      </CardContent>
    </Card>
  )
}

function CatalogItem({
  iconKey,
  name,
  detail,
}: {
  iconKey: string | undefined
  name: string
  detail: string | null
}) {
  return (
    <li className="border-line bg-raised flex items-center gap-3 rounded-[14px] border px-3 py-2">
      <AiMark iconKey={iconKey} name={name} className="size-5" />
      <div className="min-w-0">
        <p className="text-fg text-small truncate font-medium">{name}</p>
        {detail ? (
          <p className="text-fg-muted text-caption truncate">{detail}</p>
        ) : null}
      </div>
    </li>
  )
}

function resolveModelIconKey(
  model: Pick<AiModel, 'providerKey' | 'iconKey'>,
  providerByKey: ReadonlyMap<string, Pick<AiProvider, 'key' | 'name' | 'iconKey'>>
): string | undefined {
  if (model.iconKey && resolveBrandIcon(model.iconKey)) return model.iconKey
  const providerIcon = providerByKey.get(model.providerKey)?.iconKey
  if (providerIcon) return providerIcon
  if (resolveBrandIcon(`providers/${model.providerKey}`))
    return `providers/${model.providerKey}`
  return model.iconKey ?? undefined
}

/** Database-backed provider, harness, and model catalog agents report against. */
export function DeliveryCatalog({
  providers,
  harnesses,
  models,
  routes,
  harnessRoutes,
}: DeliveryCatalogProps) {
  const providerByKey = new Map(providers.map((p) => [p.key, p]))
  const routeByKey = new Map(routes.map((r) => [r.key, r]))

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <p className="text-fg-muted text-small">
          Synced from the AI runtime catalogue.
        </p>
        <Link
          href="/runs/ai-catalog"
          className="text-small text-fg underline underline-offset-4"
        >
          Open AI runtime catalogue
        </Link>
      </div>
      <CatalogSection title="Providers">
        {providers.map((provider) => (
          <CatalogItem
            key={provider.key}
            iconKey={provider.iconKey ?? undefined}
            name={provider.name}
            detail={null}
          />
        ))}
      </CatalogSection>
      <CatalogSection title="Harnesses">
        {harnesses.map((harness) => (
          <CatalogItem
            key={harness.key}
            iconKey={harness.iconKey ?? undefined}
            name={harness.name}
            detail={
              harnessRoutes
                .filter((entry) => entry.harnessKey === harness.key)
                .map(
                  (entry) => routeByKey.get(entry.routeKey)?.name ?? entry.routeKey
                )
                .join(' · ') || null
            }
          />
        ))}
      </CatalogSection>
      <CatalogSection title="Models">
        {models.map((model) => (
          <CatalogItem
            key={model.key}
            iconKey={resolveModelIconKey(model, providerByKey)}
            name={model.name}
            detail={providerByKey.get(model.providerKey)?.name ?? null}
          />
        ))}
      </CatalogSection>
    </div>
  )
}
