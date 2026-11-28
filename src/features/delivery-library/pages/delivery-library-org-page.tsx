import type { ReactNode } from 'react'
import type { HostedPageProps } from '@/app-host/extension-types'
import { resolveActionClient } from '../data/action-client'
import type { HostedWebClient } from '../data/context'
import {
  addPriceLink,
  addStarterLink,
  createCapability,
  createOffering,
  createSelection,
  deleteCapability,
  deleteOffering,
  generateSelection,
  removePriceLink,
  removeStarterLink,
  seedCatalog,
  syncDeliveryLibrary,
  updateCapability,
  updateOffering,
  type CapabilityFormInput,
} from '../data/delivery-library-actions'
import {
  type DeliveryLibraryLoaded,
  type DeliveryLibraryWebClient,
  type DeliveryLibraryWebContext,
  loadCatalog,
  loadDeliveryResources,
  loadDiscoveryDraft,
  loadEngagementSelections,
  loadPickerClientOptions,
  loadSelection,
  loadSelectionPreview,
} from '../data/delivery-library-loaders'
import { type ActionIds, finishAction, runPageAction } from '../data/finish'
import { LoadError } from '../data/notice'
import { firstParam, withQuery } from '../data/period'
import { LibraryCatalogView } from '../catalog-view'
import {
  deliveryLibraryHref,
  deliveryLibraryOfferingHref,
  deliveryLibrarySelectHref,
  deliveryLibrarySelectionHref,
} from '../constants'
import {
  DeliveryLibraryForbidden,
  DeliveryLibraryModuleDisabled,
  isDeliveryLibraryModuleEnabled,
  isForbiddenCode,
  isModuleDisabledCode,
} from '../module-gate'
import { OfferingEditorView } from '../offering-editor-view'
import {
  type SelectionPick,
  previewCatalogSelection,
} from '../selection-preview'
import {
  SelectionDetailView,
  SelectionPickerView,
} from '../selection-views'
import type { FormAction } from '../shared'

export type DeliveryLibraryOrgPageProps = Omit<HostedPageProps, 'client'> & {
  client: HostedWebClient | DeliveryLibraryWebClient
  enabledModules?: readonly string[]
}

function idsFrom(props: DeliveryLibraryOrgPageProps): ActionIds {
  return {
    organizationId: props.organizationId,
    userId: props.userId,
    actorMembershipId: props.actorMembershipId,
  }
}

function ctxFrom(props: DeliveryLibraryOrgPageProps): DeliveryLibraryWebContext {
  return {
    organizationId: props.organizationId,
    userId: props.userId,
    actorMembershipId: props.actorMembershipId,
    client: props.client,
  }
}

function text(formData: FormData, key: string): string {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

function capabilityInput(
  formData: FormData,
  offeringId?: string
): CapabilityFormInput {
  return {
    offeringId: offeringId ?? null,
    name: text(formData, 'name'),
    description: text(formData, 'description'),
    kind: text(formData, 'kind') || 'addon',
    requirementsText: text(formData, 'requirementsText'),
    effortMinHours: text(formData, 'effortMinHours'),
    effortMaxHours: text(formData, 'effortMaxHours'),
    integrationName: text(formData, 'integrationName'),
    integrationSetup: text(formData, 'integrationSetup'),
    integrationAccess: text(formData, 'integrationAccess'),
  }
}

/** Reads `cap` checkboxes and `qty_<id>` quantities from a form or query. */
function picksFrom(read: {
  caps: readonly string[]
  qty: (capabilityId: string) => string | undefined
}): SelectionPick[] {
  const seen = new Set<string>()
  const picks: SelectionPick[] = []
  for (const capabilityId of read.caps) {
    const id = capabilityId.trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    const quantity = Number.parseInt(read.qty(id) ?? '1', 10)
    picks.push({
      capabilityId: id,
      quantity: Number.isInteger(quantity) && quantity > 0 ? quantity : 1,
    })
  }
  return picks
}

function renderShell(
  props: DeliveryLibraryOrgPageProps,
  body: ReactNode
): ReactNode {
  const error = firstParam(props.searchParams, 'error')
  return (
    <div className="space-y-6 p-6">
      {error ? <LoadError message={error} /> : null}
      {body}
    </div>
  )
}

function renderFailure<T>(
  props: DeliveryLibraryOrgPageProps,
  loaded: Extract<DeliveryLibraryLoaded<T>, { status: 'error' }>
): ReactNode {
  if (isModuleDisabledCode(loaded.code)) {
    return (
      <div className="p-6">
        <DeliveryLibraryModuleDisabled message={loaded.message} />
      </div>
    )
  }
  if (isForbiddenCode(loaded.code)) {
    return (
      <div className="p-6">
        <DeliveryLibraryForbidden message={loaded.message} />
      </div>
    )
  }
  return renderShell(props, <LoadError message={loaded.message} />)
}

function makeSyncLibraryAction(ids: ActionIds): FormAction {
  return async function syncLibraryAction(formData: FormData) {
    'use server'
    const channel = text(formData, 'channel') === 'canary' ? 'canary' : 'stable'
    const client = await resolveActionClient()
    if (!client) {
      return finishAction(
        {
          ok: false,
          message:
            'Changes are not available: the host has not provided an action client.',
        },
        deliveryLibraryHref()
      )
    }
    const res = await syncDeliveryLibrary({ ...ids, client }, { channel })
    if (!res.ok) return finishAction(res, deliveryLibraryHref())
    return finishAction(
      { ok: true },
      withQuery(deliveryLibraryHref(), { synced: '1', channel })
    )
  }
}

function makeSeedCatalogAction(ids: ActionIds): FormAction {
  return async function seedCatalogAction() {
    'use server'
    const client = await resolveActionClient()
    if (!client) {
      return finishAction(
        {
          ok: false,
          message:
            'Changes are not available: the host has not provided an action client.',
        },
        deliveryLibraryHref()
      )
    }
    const res = await seedCatalog({ ...ids, client })
    if (!res.ok) return finishAction(res, deliveryLibraryHref())
    return finishAction({ ok: true }, withQuery(deliveryLibraryHref(), { seeded: '1' }))
  }
}

function makeCreateOfferingAction(ids: ActionIds): FormAction {
  return async function createOfferingAction(formData: FormData) {
    'use server'
    const client = await resolveActionClient()
    if (!client) {
      return finishAction(
        {
          ok: false,
          message:
            'Changes are not available: the host has not provided an action client.',
        },
        deliveryLibraryHref()
      )
    }
    const res = await createOffering(
      { ...ids, client },
      {
        name: text(formData, 'name'),
        kind: text(formData, 'kind') || 'website',
        description: text(formData, 'description'),
      }
    )
    if (!res.ok) return finishAction(res, deliveryLibraryHref())
    return finishAction({ ok: true }, deliveryLibraryOfferingHref(res.data.id))
  }
}

function makeUpdateOfferingAction(ids: ActionIds, offeringId: string): FormAction {
  return async function updateOfferingAction(formData: FormData) {
    'use server'
    return runPageAction(ids, deliveryLibraryOfferingHref(offeringId), (ctx) =>
      updateOffering(ctx, offeringId, {
        name: text(formData, 'name'),
        kind: text(formData, 'kind'),
        description: text(formData, 'description'),
        status: text(formData, 'status'),
        baseCapabilityId: text(formData, 'baseCapabilityId') || null,
      })
    )
  }
}

function makeDeleteOfferingAction(ids: ActionIds, offeringId: string): FormAction {
  return async function deleteOfferingAction() {
    'use server'
    const client = await resolveActionClient()
    if (!client) {
      return finishAction(
        {
          ok: false,
          message:
            'Changes are not available: the host has not provided an action client.',
        },
        deliveryLibraryOfferingHref(offeringId)
      )
    }
    const res = await deleteOffering({ ...ids, client }, offeringId)
    return finishAction(
      res,
      res.ok ? deliveryLibraryHref() : deliveryLibraryOfferingHref(offeringId)
    )
  }
}

function makeCreateCapabilityAction(ids: ActionIds, offeringId: string): FormAction {
  return async function createCapabilityAction(formData: FormData) {
    'use server'
    return runPageAction(ids, deliveryLibraryOfferingHref(offeringId), (ctx) =>
      createCapability(ctx, capabilityInput(formData, offeringId))
    )
  }
}

function makeUpdateCapabilityAction(ids: ActionIds, offeringId: string): FormAction {
  return async function updateCapabilityAction(formData: FormData) {
    'use server'
    return runPageAction(ids, deliveryLibraryOfferingHref(offeringId), (ctx) =>
      updateCapability(ctx, text(formData, 'capabilityId'), capabilityInput(formData, offeringId))
    )
  }
}

function makeDeleteCapabilityAction(ids: ActionIds, offeringId: string): FormAction {
  return async function deleteCapabilityAction(formData: FormData) {
    'use server'
    return runPageAction(ids, deliveryLibraryOfferingHref(offeringId), (ctx) =>
      deleteCapability(ctx, text(formData, 'capabilityId'))
    )
  }
}

function makeAddPriceAction(ids: ActionIds, offeringId: string): FormAction {
  return async function addPriceAction(formData: FormData) {
    'use server'
    return runPageAction(ids, deliveryLibraryOfferingHref(offeringId), (ctx) =>
      addPriceLink(ctx, text(formData, 'capabilityId'), {
        billingItemId: text(formData, 'billingItemId'),
        pricing: text(formData, 'pricing'),
        unitLabel: text(formData, 'unitLabel'),
      })
    )
  }
}

function makeRemovePriceAction(ids: ActionIds, offeringId: string): FormAction {
  return async function removePriceAction(formData: FormData) {
    'use server'
    return runPageAction(ids, deliveryLibraryOfferingHref(offeringId), (ctx) =>
      removePriceLink(ctx, text(formData, 'capabilityId'), text(formData, 'priceLinkId'))
    )
  }
}

function makeAddStarterAction(ids: ActionIds, offeringId: string): FormAction {
  return async function addStarterAction(formData: FormData) {
    'use server'
    const [path = '', commitSha = ''] = text(formData, 'resource').split('::')
    return runPageAction(ids, deliveryLibraryOfferingHref(offeringId), (ctx) =>
      addStarterLink(ctx, text(formData, 'capabilityId'), { path, commitSha })
    )
  }
}

function makeRemoveStarterAction(ids: ActionIds, offeringId: string): FormAction {
  return async function removeStarterAction(formData: FormData) {
    'use server'
    return runPageAction(ids, deliveryLibraryOfferingHref(offeringId), (ctx) =>
      removeStarterLink(ctx, text(formData, 'capabilityId'), text(formData, 'starterLinkId'))
    )
  }
}

function makeCreateSelectionAction(ids: ActionIds): FormAction {
  return async function createSelectionAction(formData: FormData) {
    'use server'
    const engagementId = text(formData, 'engagementId')
    const offeringId = text(formData, 'offeringId')
    const returnHref = deliveryLibrarySelectHref({ engagementId, offeringId })
    const picks = picksFrom({
      caps: formData.getAll('cap').filter((entry): entry is string => typeof entry === 'string'),
      qty: (id) => text(formData, `qty_${id}`) || undefined,
    })
    const client = await resolveActionClient()
    if (!client) {
      return finishAction(
        {
          ok: false,
          message:
            'Changes are not available: the host has not provided an action client.',
        },
        returnHref
      )
    }
    const res = await createSelection({ ...ids, client }, { engagementId, offeringId, picks })
    if (!res.ok) return finishAction(res, returnHref)
    return finishAction({ ok: true }, deliveryLibrarySelectionHref(res.data.id))
  }
}

function makeGenerateSelectionAction(ids: ActionIds, selectionId: string): FormAction {
  return async function generateSelectionAction(formData: FormData) {
    'use server'
    return runPageAction(ids, deliveryLibrarySelectionHref(selectionId), (ctx) =>
      generateSelection(ctx, selectionId, { projectName: text(formData, 'projectName') })
    )
  }
}

/**
 * Organization-scoped hosted page for `/x/delivery-library` and its subroutes:
 * `/offerings/:id` (catalog editor), `/select` (offering and capability
 * picker) and `/selections/:id` (saved selection and generation).
 */
export default async function DeliveryLibraryOrgPage(
  props: DeliveryLibraryOrgPageProps
): Promise<ReactNode> {
  if (!isDeliveryLibraryModuleEnabled(props.enabledModules)) {
    return (
      <div className="p-6">
        <DeliveryLibraryModuleDisabled />
      </div>
    )
  }

  const { path } = props

  if (path.length === 0) return catalogPage(props)
  if (path.length === 2 && path[0] === 'offerings' && path[1]) {
    return offeringPage(props, path[1])
  }
  if (path.length === 1 && path[0] === 'select') return selectPage(props)
  if (path.length === 2 && path[0] === 'selections' && path[1]) {
    return selectionPage(props, path[1])
  }

  return renderShell(
    props,
    <LoadError message="The requested Delivery Library page was not found." />
  )
}

async function catalogPage(props: DeliveryLibraryOrgPageProps): Promise<ReactNode> {
  const ctx = ctxFrom(props)
  const [catalog, resources] = await Promise.all([
    loadCatalog(ctx),
    loadDeliveryResources(ctx),
  ])

  if (catalog.status === 'error') return renderFailure(props, catalog)
  if (
    resources.status === 'error' &&
    (isModuleDisabledCode(resources.code) || isForbiddenCode(resources.code))
  ) {
    return renderFailure(props, resources)
  }

  const ids = idsFrom(props)
  return renderShell(
    props,
    <LibraryCatalogView
      catalog={catalog.data}
      resources={resources.status === 'ok' ? resources.data : []}
      synced={firstParam(props.searchParams, 'synced') === '1'}
      syncChannel={firstParam(props.searchParams, 'channel')}
      seeded={firstParam(props.searchParams, 'seeded') === '1'}
      onSyncLibrary={makeSyncLibraryAction(ids)}
      onSeedCatalog={makeSeedCatalogAction(ids)}
      onCreateOffering={makeCreateOfferingAction(ids)}
    />
  )
}

async function offeringPage(
  props: DeliveryLibraryOrgPageProps,
  offeringId: string
): Promise<ReactNode> {
  const ctx = ctxFrom(props)
  const [catalog, resources] = await Promise.all([
    loadCatalog(ctx),
    loadDeliveryResources(ctx),
  ])
  if (catalog.status === 'error') return renderFailure(props, catalog)

  const offering = catalog.data.offerings.find((item) => item.id === offeringId)
  if (!offering) {
    return renderShell(props, <LoadError message="The offering was not found." />)
  }

  const ids = idsFrom(props)
  return renderShell(
    props,
    <OfferingEditorView
      offering={offering}
      resources={resources.status === 'ok' ? resources.data : []}
      onUpdateOffering={makeUpdateOfferingAction(ids, offeringId)}
      onDeleteOffering={makeDeleteOfferingAction(ids, offeringId)}
      onCreateCapability={makeCreateCapabilityAction(ids, offeringId)}
      onUpdateCapability={makeUpdateCapabilityAction(ids, offeringId)}
      onDeleteCapability={makeDeleteCapabilityAction(ids, offeringId)}
      onAddPrice={makeAddPriceAction(ids, offeringId)}
      onRemovePrice={makeRemovePriceAction(ids, offeringId)}
      onAddStarter={makeAddStarterAction(ids, offeringId)}
      onRemoveStarter={makeRemoveStarterAction(ids, offeringId)}
    />
  )
}

async function selectPage(props: DeliveryLibraryOrgPageProps): Promise<ReactNode> {
  const ctx = ctxFrom(props)
  const { searchParams } = props
  const engagementId = firstParam(searchParams, 'engagementId')?.trim() || undefined
  const offeringId = firstParam(searchParams, 'offeringId')?.trim() || undefined
  const inquiry = firstParam(searchParams, 'inquiry')?.trim() || undefined
  const capParam = searchParams['cap']
  const caps = Array.isArray(capParam) ? capParam : capParam ? [capParam] : []
  const picks = picksFrom({
    caps,
    qty: (id) => firstParam(searchParams, `qty_${id}`),
  })

  const catalog = await loadCatalog(ctx)
  if (catalog.status === 'error') return renderFailure(props, catalog)

  const clientOptions = await loadPickerClientOptions(ctx, props.enabledModules)
  const offering = catalog.data.offerings.find((item) => item.id === offeringId)

  const [existing, discovery] =
    offering && engagementId
      ? await Promise.all([
          loadEngagementSelections(ctx, engagementId),
          loadDiscoveryDraft(ctx, {
            offeringId: offering.id,
            inquiry,
          }),
        ])
      : [null, null]

  if (existing?.status === 'error' && isForbiddenCode(existing.code)) {
    return renderFailure(props, existing)
  }

  const preview =
    offering && engagementId && picks.length > 0
      ? previewCatalogSelection(offering, catalog.data.sharedCapabilities, picks)
      : null

  return renderShell(
    props,
    <SelectionPickerView
      catalog={catalog.data}
      values={{ engagementId, offeringId, inquiry, picks }}
      engagements={clientOptions.engagements}
      customersEnabled={clientOptions.customersEnabled}
      preview={preview}
      existingSelections={existing?.status === 'ok' ? existing.data : []}
      discoveryDraft={discovery?.status === 'ok' ? discovery.data : null}
      discoveryError={discovery?.status === 'error' ? discovery.message : undefined}
      onCreateSelection={makeCreateSelectionAction(idsFrom(props))}
    />
  )
}

async function selectionPage(
  props: DeliveryLibraryOrgPageProps,
  selectionId: string
): Promise<ReactNode> {
  const ctx = ctxFrom(props)
  const [selection, catalog] = await Promise.all([
    loadSelection(ctx, selectionId),
    loadCatalog(ctx),
  ])
  if (selection.status === 'error') return renderFailure(props, selection)
  if (catalog.status === 'error') return renderFailure(props, catalog)

  const preview = await loadSelectionPreview(ctx, selectionId)
  if (
    preview.status === 'error' &&
    (isModuleDisabledCode(preview.code) || isForbiddenCode(preview.code))
  ) {
    return renderFailure(props, preview)
  }

  const everyCapability = [
    ...catalog.data.offerings.flatMap((item) => item.capabilities),
    ...catalog.data.sharedCapabilities,
  ]
  const capabilityNames = Object.fromEntries(
    everyCapability.map((item) => [item.id, item.name])
  )
  const offeringName =
    catalog.data.offerings.find((item) => item.id === selection.data.offeringId)?.name ??
    selection.data.offeringId

  return renderShell(
    props,
    <SelectionDetailView
      selection={selection.data}
      offeringName={offeringName}
      capabilityNames={capabilityNames}
      preview={preview.status === 'ok' ? preview.data : null}
      previewError={preview.status === 'error' ? preview.message : undefined}
      onGenerate={makeGenerateSelectionAction(idsFrom(props), selectionId)}
    />
  )
}
