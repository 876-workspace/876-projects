import type { ReactNode } from 'react'
import type {
  CatalogDto,
  DeliveryLibraryResourceDto,
  ResolvedCapabilityDto,
} from '@876/projects/delivery-library'
import { formatRequirementsText } from './data/delivery-library-actions'
import { PageHeader, PageTitle } from '@/design-system/layout/page'
import { CapabilityPrices, formatPriceLabel } from './catalog-view'
import {
  CAPABILITY_KINDS,
  OFFERING_KINDS,
  deliveryLibraryHref,
  deliveryLibrarySelectHref,
  formatCapabilityKind,
} from './constants'
import {
  CommitShaBadge,
  DESTRUCTIVE_BUTTON_CLASS,
  DeliveryLibrarySubnav,
  type FormAction,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
} from './shared'
import { GuardedForm } from '@/design-system/adaptive/form/guarded-form'

export type OfferingEditorActions = {
  onUpdateOffering: FormAction
  onDeleteOffering: FormAction
  onCreateCapability: FormAction
  onUpdateCapability: FormAction
  onDeleteCapability: FormAction
  onAddPrice: FormAction
  onRemovePrice: FormAction
  onAddStarter: FormAction
  onRemoveStarter: FormAction
}

export type OfferingEditorViewProps = OfferingEditorActions & {
  offering: CatalogDto['offerings'][number]
  resources: readonly DeliveryLibraryResourceDto[]
}

const FIELD = `${INPUT_CLASS} w-full`
const LABEL = 'space-y-1 text-xs text-muted-foreground'

function CapabilityFields({
  capability,
}: {
  capability?: ResolvedCapabilityDto
}): ReactNode {
  return (
    <>
      <label className={LABEL}>
        Name
        <input
          name="name"
          required
          defaultValue={capability?.name}
          maxLength={200}
          className={FIELD}
        />
      </label>
      <label className={LABEL}>
        Kind
        <select
          name="kind"
          defaultValue={capability?.kind ?? 'addon'}
          className={FIELD}
        >
          {CAPABILITY_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {formatCapabilityKind(kind)}
            </option>
          ))}
        </select>
      </label>
      <label className={`${LABEL} sm:col-span-2`}>
        Description
        <textarea
          name="description"
          required
          rows={2}
          defaultValue={capability?.description}
          className={FIELD}
        />
      </label>
      <label className={LABEL}>
        Effort min (hours)
        <input
          name="effortMinHours"
          type="number"
          min={0}
          step="any"
          required
          defaultValue={capability?.effortMinHours ?? 0}
          className={FIELD}
        />
      </label>
      <label className={LABEL}>
        Effort max (hours)
        <input
          name="effortMaxHours"
          type="number"
          min={0}
          step="any"
          required
          defaultValue={capability?.effortMaxHours ?? 0}
          className={FIELD}
        />
      </label>
      <label className={`${LABEL} sm:col-span-2`}>
        Requirements
        <textarea
          name="requirementsText"
          rows={8}
          defaultValue={
            capability ? formatRequirementsText(capability.requirements) : ''
          }
          className={`${FIELD} font-mono text-xs`}
          aria-describedby="requirements-help"
        />
        <span id="requirements-help" className="block">
          Start each requirement with “# Title”, then a summary line, “- ”
          acceptance criteria, optional “! ” exclusions and an optional “@high”
          priority.
        </span>
      </label>
      <fieldset className="grid gap-3 rounded border p-3 sm:col-span-2 sm:grid-cols-3">
        <legend className="text-muted-foreground px-1 text-xs">
          Integration target (integration capabilities only)
        </legend>
        <label className={LABEL}>
          Application
          <input
            name="integrationName"
            defaultValue={capability?.integrationTarget?.name}
            className={FIELD}
          />
        </label>
        <label className={LABEL}>
          Setup it needs
          <input
            name="integrationSetup"
            defaultValue={capability?.integrationTarget?.setup}
            className={FIELD}
          />
        </label>
        <label className={LABEL}>
          Access it needs
          <input
            name="integrationAccess"
            defaultValue={capability?.integrationTarget?.access}
            className={FIELD}
          />
        </label>
      </fieldset>
    </>
  )
}

function CapabilityEditor({
  capability,
  resources,
  actions,
}: {
  capability: ResolvedCapabilityDto
  resources: readonly DeliveryLibraryResourceDto[]
  actions: OfferingEditorActions
}): ReactNode {
  return (
    <details
      data-testid={`capability-editor-${capability.id}`}
      className="rounded border p-3"
    >
      <summary className="cursor-pointer text-sm font-medium">
        {capability.name}{' '}
        <span className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-xs font-normal">
          {formatCapabilityKind(capability.kind)}
        </span>
      </summary>

      <div className="mt-3 space-y-4">
        <form
          action={actions.onUpdateCapability}
          data-testid={`update-capability-form-${capability.id}`}
          className="grid gap-3 sm:grid-cols-2"
        >
          <input type="hidden" name="capabilityId" value={capability.id} />
          <CapabilityFields capability={capability} />
          <div className="sm:col-span-2">
            <button type="submit" className={PRIMARY_BUTTON_CLASS}>
              Save capability
            </button>
          </div>
        </form>

        <section
          className="space-y-2"
          data-testid={`price-links-${capability.id}`}
        >
          <h3 className="text-muted-foreground text-xs font-semibold uppercase">
            Price links (Billing items)
          </h3>
          <CapabilityPrices capability={capability} />
          <ul className="space-y-1">
            {capability.prices.map((price) => (
              <li key={price.id} className="flex items-center gap-2 text-xs">
                <span className="font-mono">{price.billingItemId}</span>
                <span className="text-muted-foreground">
                  {formatPriceLabel(price)}
                </span>
                <form action={actions.onRemovePrice}>
                  <input
                    type="hidden"
                    name="capabilityId"
                    value={capability.id}
                  />
                  <input type="hidden" name="priceLinkId" value={price.id} />
                  <button
                    type="submit"
                    className={DESTRUCTIVE_BUTTON_CLASS}
                    data-testid={`remove-price-${price.id}`}
                  >
                    Remove
                  </button>
                </form>
              </li>
            ))}
          </ul>
          <GuardedForm
            action={actions.onAddPrice}
            data-testid={`add-price-form-${capability.id}`}
            className="flex flex-wrap items-end gap-2"
          >
            <input type="hidden" name="capabilityId" value={capability.id} />
            <label className={LABEL}>
              Billing item ID
              <input name="billingItemId" required className={INPUT_CLASS} />
            </label>
            <label className={LABEL}>
              Pricing
              <select name="pricing" className={INPUT_CLASS}>
                <option value="fixed">Fixed</option>
                <option value="per_unit">Per unit</option>
              </select>
            </label>
            <label className={LABEL}>
              Unit label (per unit)
              <input
                name="unitLabel"
                placeholder="table"
                className={INPUT_CLASS}
              />
            </label>
            <button type="submit" className={SECONDARY_BUTTON_CLASS}>
              Link Billing item
            </button>
          </GuardedForm>
        </section>

        <section
          className="space-y-2"
          data-testid={`starter-links-${capability.id}`}
        >
          <h3 className="text-muted-foreground text-xs font-semibold uppercase">
            Starter links (pinned by commit SHA)
          </h3>
          {capability.starters.length === 0 ? (
            <p className="text-muted-foreground text-xs">No starters linked.</p>
          ) : (
            <ul className="space-y-1">
              {capability.starters.map((starter) => (
                <li
                  key={starter.id}
                  className="flex flex-wrap items-center gap-2 text-xs"
                >
                  <span className="font-mono">{starter.path}</span>
                  <CommitShaBadge sha={starter.commitSha} />
                  <form action={actions.onRemoveStarter}>
                    <input
                      type="hidden"
                      name="capabilityId"
                      value={capability.id}
                    />
                    <input
                      type="hidden"
                      name="starterLinkId"
                      value={starter.id}
                    />
                    <button
                      type="submit"
                      className={DESTRUCTIVE_BUTTON_CLASS}
                      data-testid={`remove-starter-${starter.id}`}
                    >
                      Remove
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          {resources.length > 0 ? (
            <form
              action={actions.onAddStarter}
              data-testid={`add-starter-form-${capability.id}`}
              className="flex flex-wrap items-end gap-2"
            >
              <input type="hidden" name="capabilityId" value={capability.id} />
              <label className={LABEL}>
                Library resource
                <select name="resource" className={INPUT_CLASS}>
                  {resources.map((resource) => (
                    <option
                      key={resource.path}
                      value={`${resource.path}::${resource.commitSha}`}
                    >
                      {resource.kind}: {resource.title}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className={SECONDARY_BUTTON_CLASS}>
                Link resource
              </button>
            </form>
          ) : null}
        </section>

        <form action={actions.onDeleteCapability}>
          <input type="hidden" name="capabilityId" value={capability.id} />
          <button
            type="submit"
            className={DESTRUCTIVE_BUTTON_CLASS}
            data-testid={`delete-capability-${capability.id}`}
          >
            Delete capability
          </button>
        </form>
      </div>
    </details>
  )
}

export function OfferingEditorView({
  offering,
  resources,
  ...actions
}: OfferingEditorViewProps): ReactNode {
  return (
    <div className="space-y-6" data-testid="offering-editor-view">
      <DeliveryLibrarySubnav active="catalog" />
      <PageHeader
        actions={
          offering.status === 'active' ? (
            <a
              href={deliveryLibrarySelectHref({ offeringId: offering.id })}
              className={PRIMARY_BUTTON_CLASS}
            >
              Pick services
            </a>
          ) : (
            <span className="bg-muted text-muted-foreground rounded px-2 py-1 text-xs">
              Retired
            </span>
          )
        }
      >
        <a
          href={deliveryLibraryHref()}
          className="text-muted-foreground text-xs hover:underline"
        >
          ← Service catalog
        </a>
        <PageTitle>{offering.name}</PageTitle>
      </PageHeader>

      <GuardedForm
        action={actions.onUpdateOffering}
        data-testid="update-offering-form"
        className="grid gap-3 rounded border p-4 sm:grid-cols-2"
      >
        <h2 className="text-sm font-semibold sm:col-span-2">Offering</h2>
        <label className={LABEL}>
          Name
          <input
            name="name"
            required
            defaultValue={offering.name}
            className={FIELD}
          />
        </label>
        <label className={LABEL}>
          Kind
          <select name="kind" defaultValue={offering.kind} className={FIELD}>
            {OFFERING_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {kind}
              </option>
            ))}
          </select>
        </label>
        <label className={`${LABEL} sm:col-span-2`}>
          Description
          <textarea
            name="description"
            required
            rows={2}
            defaultValue={offering.description}
            className={FIELD}
          />
        </label>
        <label className={LABEL}>
          Status
          <select
            name="status"
            defaultValue={offering.status}
            className={FIELD}
          >
            <option value="active">Active</option>
            <option value="retired">Retired</option>
          </select>
        </label>
        <label className={LABEL}>
          Base capability
          <select
            name="baseCapabilityId"
            defaultValue={offering.baseCapabilityId ?? ''}
            className={FIELD}
          >
            <option value="">None</option>
            {offering.capabilities
              .filter((capability) => capability.kind === 'base')
              .map((capability) => (
                <option key={capability.id} value={capability.id}>
                  {capability.name}
                </option>
              ))}
          </select>
        </label>
        <div className="flex gap-2 sm:col-span-2">
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            Save offering
          </button>
        </div>
      </GuardedForm>

      <section className="space-y-3" data-testid="capabilities-section">
        <h2 className="text-sm font-semibold">Capabilities</h2>
        {offering.capabilities.length === 0 ? (
          <p
            data-testid="capabilities-empty"
            className="text-muted-foreground rounded border border-dashed p-4 text-sm"
          >
            This offering has no capabilities yet. Add a base capability below.
          </p>
        ) : (
          offering.capabilities.map((capability) => (
            <CapabilityEditor
              key={capability.id}
              capability={capability}
              resources={resources}
              actions={actions}
            />
          ))
        )}
      </section>

      <form
        action={actions.onCreateCapability}
        data-testid="create-capability-form"
        className="grid gap-3 rounded border p-4 sm:grid-cols-2"
      >
        <h2 className="text-sm font-semibold sm:col-span-2">
          Add a capability
        </h2>
        <CapabilityFields />
        <div className="sm:col-span-2">
          <button type="submit" className={PRIMARY_BUTTON_CLASS}>
            Add capability
          </button>
        </div>
      </form>

      <form
        action={actions.onDeleteOffering}
        data-testid="delete-offering-form"
        className="rounded border p-4"
      >
        <p className="text-muted-foreground mb-2 text-xs">
          An offering with capabilities or engagement selections cannot be
          deleted; retire it instead.
        </p>
        <button type="submit" className={DESTRUCTIVE_BUTTON_CLASS}>
          Delete offering
        </button>
      </form>
    </div>
  )
}
