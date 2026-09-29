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

import { AiMark } from '@/features/delivery/components/ai-mark'

function CatalogSection({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold">{title}</h2>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{children}</ul>
    </section>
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
    <li className="876-card flex items-center gap-3 px-3 py-2">
      <AiMark iconKey={iconKey} name={name} className="size-5" />
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{name}</p>
        {detail ? (
          <p className="text-muted-foreground truncate text-xs">{detail}</p>
        ) : null}
      </div>
    </li>
  )
}

/** The built-in provider, harness, and model catalog agents report against. */
export function DeliveryCatalog() {
  return (
    <div className="space-y-6">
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
