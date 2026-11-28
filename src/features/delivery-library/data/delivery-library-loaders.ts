import type { RequestOptions, Result } from '@876/projects'
import type {
  CatalogDto,
  DeliveryLibraryResourceDto,
  DiscoveryDraftResultDto,
  GenerateDiscoveryInput,
  ListDeliveryResourcesInput,
  ProjectPinnedResourcesSummaryDto,
  SelectionDto,
  SelectionPreviewDto,
  createDeliveryLibraryResource,
} from '@876/projects/delivery-library'
import type { HostedWebClient, HostedWebContext } from './context'
import {
  deliveryLibraryErrorCode,
  deliveryLibraryErrorMessage,
} from './errors'

export type DeliveryLibraryResourceClient = ReturnType<
  typeof createDeliveryLibraryResource
>

export type DeliveryLibraryCustomerOption = {
  id: string
  name: string
  companyName?: string | null
  status?: string
}

export type DeliveryLibraryEngagementOption = {
  id: string
  key: string
  name: string
  billingCustomerId?: string
  status?: string
}

type OptionalCustomersExtensions = {
  customers?: {
    list(
      organizationId: string,
      query?: { status?: 'ACTIVE' | 'ARCHIVED'; limit?: number },
      options?: RequestOptions
    ): Promise<Result<{ data: readonly DeliveryLibraryCustomerOption[] }>>
  }
  engagements?: {
    list(
      organizationId: string,
      query?: { billingCustomerId?: string; limit?: number },
      options?: RequestOptions
    ): Promise<Result<{ data: readonly DeliveryLibraryEngagementOption[] }>>
  }
}

/**
 * Structural client for Delivery Library web loaders and server actions.
 * Extends `HostedWebClient` locally without modifying `web/data/context.ts`.
 */
export type DeliveryLibraryWebClient = Partial<HostedWebClient> &
  OptionalCustomersExtensions & {
    deliveryLibrary?: DeliveryLibraryResourceClient
    extensions?: Partial<HostedWebClient['extensions']> &
      OptionalCustomersExtensions & {
        deliveryLibrary?: DeliveryLibraryResourceClient
      }
  }

export type DeliveryLibraryWebContext = Omit<HostedWebContext, 'client'> & {
  client: HostedWebClient | DeliveryLibraryWebClient
}

export type DeliveryLibraryLoaded<T> =
  | { status: 'ok'; data: T }
  | { status: 'error'; message: string; code?: string }

export function getDeliveryLibraryClient(
  client: HostedWebClient | DeliveryLibraryWebClient
): DeliveryLibraryResourceClient | null {
  const candidate = client as DeliveryLibraryWebClient
  return (
    candidate.deliveryLibrary ??
    candidate.extensions?.deliveryLibrary ??
    null
  )
}

function failDeliveryLibrary(error: unknown): DeliveryLibraryLoaded<never> {
  const code = deliveryLibraryErrorCode(error)
  return {
    status: 'error',
    message: deliveryLibraryErrorMessage(error),
    ...(code ? { code } : {}),
  }
}

async function guardDeliveryLibrary<T>(
  ctx: DeliveryLibraryWebContext,
  run: (
    deliveryLibrary: DeliveryLibraryResourceClient
  ) => Promise<DeliveryLibraryLoaded<T>>
): Promise<DeliveryLibraryLoaded<T>> {
  const deliveryLibrary = getDeliveryLibraryClient(ctx.client)
  if (!deliveryLibrary) {
    return {
      status: 'error',
      message: 'Delivery Library extension client is not available.',
    }
  }
  try {
    return await run(deliveryLibrary)
  } catch (error) {
    return failDeliveryLibrary(error)
  }
}

function unwrap<T>(res: Result<T>): DeliveryLibraryLoaded<T> {
  return res.error
    ? failDeliveryLibrary(res.error)
    : { status: 'ok', data: res.data }
}

export function loadCatalog(
  ctx: DeliveryLibraryWebContext
): Promise<DeliveryLibraryLoaded<CatalogDto>> {
  return guardDeliveryLibrary(ctx, async (lib) =>
    unwrap(await lib.getCatalog(ctx.organizationId))
  )
}

export function loadDeliveryResources(
  ctx: DeliveryLibraryWebContext,
  query?: ListDeliveryResourcesInput
): Promise<DeliveryLibraryLoaded<DeliveryLibraryResourceDto[]>> {
  return guardDeliveryLibrary(ctx, async (lib) => {
    const res = await lib.listResources(ctx.organizationId, query)
    return res.error
      ? failDeliveryLibrary(res.error)
      : { status: 'ok', data: res.data.data }
  })
}

export function loadSelection(
  ctx: DeliveryLibraryWebContext,
  selectionId: string
): Promise<DeliveryLibraryLoaded<SelectionDto>> {
  return guardDeliveryLibrary(ctx, async (lib) =>
    unwrap(await lib.getSelection(ctx.organizationId, selectionId))
  )
}

export function loadSelectionPreview(
  ctx: DeliveryLibraryWebContext,
  selectionId: string
): Promise<DeliveryLibraryLoaded<SelectionPreviewDto>> {
  return guardDeliveryLibrary(ctx, async (lib) =>
    unwrap(await lib.previewSelection(ctx.organizationId, selectionId))
  )
}

export function loadEngagementSelections(
  ctx: DeliveryLibraryWebContext,
  engagementId: string
): Promise<DeliveryLibraryLoaded<SelectionDto[]>> {
  return guardDeliveryLibrary(ctx, async (lib) => {
    const res = await lib.listSelections(ctx.organizationId, engagementId)
    return res.error
      ? failDeliveryLibrary(res.error)
      : { status: 'ok', data: res.data.data }
  })
}

export function loadDiscoveryDraft(
  ctx: DeliveryLibraryWebContext,
  input: Omit<GenerateDiscoveryInput, 'inquiry'> & { inquiry?: string }
): Promise<DeliveryLibraryLoaded<DiscoveryDraftResultDto>> {
  const trimmedInquiry = input.inquiry?.trim()
  const inquiry =
    trimmedInquiry && trimmedInquiry.length > 0
      ? trimmedInquiry
      : 'Initial discovery scope review for the selected offering.'

  return guardDeliveryLibrary(ctx, async (lib) =>
    unwrap(
      await lib.generateDiscovery(ctx.organizationId, {
        offeringId: input.offeringId,
        inquiry,
        ...(input.notes && input.notes.length > 0 ? { notes: input.notes } : {}),
        ...(input.answeredCapabilities && input.answeredCapabilities.length > 0
          ? { answeredCapabilities: input.answeredCapabilities }
          : {}),
      })
    )
  )
}

export function loadProjectPins(
  ctx: DeliveryLibraryWebContext,
  projectId: string
): Promise<DeliveryLibraryLoaded<ProjectPinnedResourcesSummaryDto>> {
  return guardDeliveryLibrary(ctx, async (lib) =>
    unwrap(await lib.getProjectPins(ctx.organizationId, projectId))
  )
}

/**
 * Loads optional Customers and Engagements options for the service picker.
 * Returns empty lists when the Customers module is disabled or unreachable so the
 * wizard degrades gracefully without blocking the catalog.
 */
export async function loadPickerClientOptions(
  ctx: DeliveryLibraryWebContext,
  enabledModules?: readonly string[]
): Promise<{
  customersEnabled: boolean
  customers: DeliveryLibraryCustomerOption[]
  engagements: DeliveryLibraryEngagementOption[]
}> {
  if (enabledModules !== undefined && !enabledModules.includes('customers')) {
    return { customersEnabled: false, customers: [], engagements: [] }
  }

  const candidate = ctx.client as DeliveryLibraryWebClient
  const customersClient =
    candidate.customers ?? candidate.extensions?.customers
  const engagementsClient =
    candidate.engagements ?? candidate.extensions?.engagements
  if (!customersClient && !engagementsClient) {
    return { customersEnabled: false, customers: [], engagements: [] }
  }

  let customers: DeliveryLibraryCustomerOption[] = []
  let engagements: DeliveryLibraryEngagementOption[] = []
  let sawModuleDisabled = false

  if (customersClient) {
    try {
      const res = await customersClient.list(ctx.organizationId, {
        status: 'ACTIVE',
        limit: 100,
      })
      if (res.error) {
        const code = deliveryLibraryErrorCode(res.error)
        if (
          code === 'projects/module-disabled' ||
          code === 'projects/forbidden'
        ) {
          sawModuleDisabled = true
        }
      } else {
        customers = [...res.data.data]
      }
    } catch {
      customers = []
    }
  }

  if (engagementsClient && !sawModuleDisabled) {
    try {
      const res = await engagementsClient.list(ctx.organizationId, {
        limit: 100,
      })
      if (res.error) {
        const code = deliveryLibraryErrorCode(res.error)
        if (
          code === 'projects/module-disabled' ||
          code === 'projects/forbidden'
        ) {
          sawModuleDisabled = true
        }
      } else {
        engagements = [...res.data.data]
      }
    } catch {
      engagements = []
    }
  }

  return {
    customersEnabled: !sawModuleDisabled,
    customers,
    engagements,
  }
}
