import type { ReactNode } from 'react'

import {
  DELIVERY_HARNESSES,
  DELIVERY_MODELS,
  DELIVERY_PROVIDERS,
  findDeliveryProvider,
  listDeliveryHarnessRoutes,
  findDeliveryRoute,
  resolveDeliveryModelIconKey,
} from '@876/projects/delivery-catalog'

import { AiBrandIcon as AiMark } from '../../../../../ai/branding/react/ai-brand-icon.js'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'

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

/** The built-in provider, harness, and model catalog agents report against. */
export function DeliveryCatalog() {
  return (
    <div className="flex flex-col gap-6">
      <CatalogSection title="Providers">
        {DELIVERY_PROVIDERS.map((provider) => (
          <CatalogItem
            key={provider.key}
            iconKey={provider.iconKey}
            name={provider.name}
            detail={null}
          />
        ))}
      </CatalogSection>
      <CatalogSection title="Harnesses">
        {DELIVERY_HARNESSES.map((harness) => (
          <CatalogItem
            key={harness.key}
            iconKey={harness.iconKey}
            name={harness.name}
            detail={
              listDeliveryHarnessRoutes(harness.key)
                .map(
                  (entry) =>
                    findDeliveryRoute(entry.routeKey)?.name ?? entry.routeKey
                )
                .join(' · ') || null
            }
          />
        ))}
      </CatalogSection>
      <CatalogSection title="Models">
        {DELIVERY_MODELS.map((model) => (
          <CatalogItem
            key={model.key}
            iconKey={resolveDeliveryModelIconKey(model)}
            name={model.name}
            detail={findDeliveryProvider(model.providerKey)?.name ?? null}
          />
        ))}
      </CatalogSection>
    </div>
  )
}
