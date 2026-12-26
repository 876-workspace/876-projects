import type { ReactNode } from 'react'
import type {
  CatalogDto,
  DeliveryLibraryResourceDto,
  ResolvedCapabilityDto,
  ResolvedPriceDto,
} from '@876/projects/delivery-library'
import { formatMoneyOrUnpriced } from '@/features/finance/format-money'
import {
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import {
  OFFERING_KINDS,
  deliveryLibraryOfferingHref,
  deliveryLibrarySelectHref,
  formatCapabilityKind,
} from './constants'
import {
  DeliveryLibrarySubnav,
  type FormAction,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  PinnedResourceTable,
  SECONDARY_BUTTON_CLASS,
} from './shared'
import { GuardedForm } from '@/design-system/adaptive/form/guarded-form'

export type LibraryCatalogViewProps = {
  catalog: CatalogDto
  resources?: readonly DeliveryLibraryResourceDto[]
  synced?: boolean
  syncChannel?: string
  seeded?: boolean
  onSyncLibrary: FormAction
  onSeedCatalog: FormAction
  onCreateOffering: FormAction
}

export function formatPriceLabel(price: ResolvedPriceDto): string {
  const amount = formatMoneyOrUnpriced(
    price.unitAmount,
    price.currency ?? 'USD'
  )
  const unit =
    price.pricing === 'per_unit' ? ` per ${price.unitLabel ?? 'unit'}` : ''
  return `${amount}${unit}`
}

export function CapabilityPrices({
  capability,
}: {
  capability: ResolvedCapabilityDto
}): ReactNode {
  if (capability.prices.length === 0) {
    return (
      <span
        data-testid={`capability-unpriced-${capability.id}`}
        className="text-muted-foreground text-xs"
      >
        No price link
      </span>
    )
  }
  return (
    <ul className="space-y-0.5 text-xs">
      {capability.prices.map((price) => (
        <li
          key={price.id}
          data-testid={`capability-price-${price.id}`}
          className={price.available ? undefined : 'text-destructive'}
        >
          <span className="font-medium">{formatPriceLabel(price)}</span>{' '}
          <span className="text-muted-foreground">
            {price.itemName ?? price.billingItemId}
            {price.available ? '' : ' (Billing item unavailable)'}
          </span>
        </li>
      ))}
    </ul>
  )
}

function CapabilityRow({
  capability,
}: {
  capability: ResolvedCapabilityDto
}): ReactNode {
  return (
    <li
      data-testid={`capability-${capability.id}`}
      className="flex flex-wrap items-start justify-between gap-3 py-2"
    >
      <div className="min-w-0 flex-1">
        <p className="text-foreground text-sm font-medium">
          {capability.name}{' '}
          <span className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-xs font-normal">
            {formatCapabilityKind(capability.kind)}
          </span>
        </p>
        <p className="text-muted-foreground text-xs">
          {capability.description}
        </p>
        {capability.integrationTarget ? (
          <p className="text-muted-foreground text-xs">
            Connects to {capability.integrationTarget.name}
          </p>
        ) : null}
      </div>
      <CapabilityPrices capability={capability} />
    </li>
  )
}

function OfferingCard({
  offering,
}: {
  offering: CatalogDto['offerings'][number]
}): ReactNode {
  return (
    <article
      data-testid={`offering-card-${offering.id}`}
      className="space-y-3 rounded-lg border p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-foreground text-base font-semibold">
            {offering.name}
          </h2>
          <p className="text-muted-foreground text-xs">
            {offering.kind} · {offering.status}
          </p>
        </div>
        <div className="flex gap-2">
          <a
            data-testid={`edit-offering-${offering.id}`}
            href={deliveryLibraryOfferingHref(offering.id)}
            className={SECONDARY_BUTTON_CLASS}
          >
            Edit
          </a>
          {offering.status === 'active' ? (
            <a
              data-testid={`select-offering-${offering.id}`}
              href={deliveryLibrarySelectHref({ offeringId: offering.id })}
              className={PRIMARY_BUTTON_CLASS}
            >
              Pick services
            </a>
          ) : null}
        </div>
      </div>
      <p className="text-muted-foreground text-sm">{offering.description}</p>
      <ul className="divide-y">
        {offering.capabilities.map((capability) => (
          <CapabilityRow key={capability.id} capability={capability} />
        ))}
      </ul>
    </article>
  )
}

export function CreateOfferingForm({
  action,
}: {
  action: FormAction
}): ReactNode {
  return (
    <GuardedForm
      action={action}
      data-testid="create-offering-form"
      className="grid gap-3 rounded border p-4 sm:grid-cols-2"
    >
      <h2 className="text-sm font-semibold sm:col-span-2">Add an offering</h2>
      <label className="text-muted-foreground space-y-1 text-xs">
        Name
        <input
          name="name"
          required
          maxLength={200}
          className={`${INPUT_CLASS} w-full`}
        />
      </label>
      <label className="text-muted-foreground space-y-1 text-xs">
        Kind
        <select name="kind" className={`${INPUT_CLASS} w-full`}>
          {OFFERING_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {kind}
            </option>
          ))}
        </select>
      </label>
      <label className="text-muted-foreground space-y-1 text-xs sm:col-span-2">
        Description
        <textarea
          name="description"
          required
          rows={2}
          className={`${INPUT_CLASS} w-full`}
        />
      </label>
      <div className="sm:col-span-2">
        <button type="submit" className={PRIMARY_BUTTON_CLASS}>
          Add offering
        </button>
      </div>
    </GuardedForm>
  )
}

export function LibraryCatalogView({
  catalog,
  resources = [],
  synced,
  syncChannel,
  seeded,
  onSyncLibrary,
  onSeedCatalog,
  onCreateOffering,
}: LibraryCatalogViewProps): ReactNode {
  return (
    <div className="space-y-6" data-testid="library-catalog-view">
      <DeliveryLibrarySubnav active="catalog" />
      <PageHeader>
        <PageTitle>Service catalog</PageTitle>
        <PageDescription>
          What the agency sells: offerings, the capabilities each includes, and
          the Billing items that price them. Prices are read from Billing and
          never stored here.
        </PageDescription>
      </PageHeader>

      {seeded ? (
        <p
          role="status"
          data-testid="seed-catalog-banner"
          className="bg-muted/30 rounded border p-3 text-xs"
        >
          Starter catalog loaded. Existing offerings were left unchanged. Link
          Billing items to price each capability.
        </p>
      ) : null}

      {catalog.offerings.length === 0 ? (
        <div
          data-testid="catalog-empty"
          className="text-muted-foreground space-y-3 rounded border border-dashed p-6 text-sm"
        >
          <p className="text-foreground font-medium">
            The catalog has no offerings yet
          </p>
          <p>
            Load the starter catalog (restaurant, store, personal and
            repair-shop sites plus an Efesto application integration), or add
            your own offering below.
          </p>
          <form action={onSeedCatalog} data-testid="seed-catalog-form">
            <button type="submit" className={PRIMARY_BUTTON_CLASS}>
              Load starter catalog
            </button>
          </form>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {catalog.offerings.map((offering) => (
            <OfferingCard key={offering.id} offering={offering} />
          ))}
        </div>
      )}

      {catalog.sharedCapabilities.length > 0 ? (
        <section
          data-testid="shared-capabilities"
          className="space-y-2 rounded-lg border p-4"
        >
          <h2 className="text-sm font-semibold">Shared capabilities</h2>
          <p className="text-muted-foreground text-xs">
            Available on every offering.
          </p>
          <ul className="divide-y">
            {catalog.sharedCapabilities.map((capability) => (
              <CapabilityRow key={capability.id} capability={capability} />
            ))}
          </ul>
        </section>
      ) : null}

      <CreateOfferingForm action={onCreateOffering} />

      <section className="space-y-3" data-testid="library-resources">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">Code templates in git</h2>
            <p className="text-muted-foreground text-xs">
              Starters, stacks, skills, components and quality checklists,
              pinned by commit SHA.
            </p>
          </div>
          <form
            action={onSyncLibrary}
            data-testid="sync-library-form"
            className="flex items-center gap-2"
          >
            <select
              name="channel"
              defaultValue={syncChannel ?? 'stable'}
              className={INPUT_CLASS}
            >
              <option value="stable">stable</option>
              <option value="canary">canary</option>
            </select>
            <button type="submit" className={SECONDARY_BUTTON_CLASS}>
              Sync guidance
            </button>
          </form>
        </div>
        {synced ? (
          <p
            role="status"
            data-testid="sync-library-banner"
            className="bg-muted/30 rounded border p-3 text-xs"
          >
            Delivery Library guidance synced to the {syncChannel ?? 'stable'}{' '}
            channel.
          </p>
        ) : null}
        <PinnedResourceTable
          resources={resources}
          testId="library-resources-table"
        />
      </section>
    </div>
  )
}
