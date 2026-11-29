import type { RequestOptions, Result } from '../../types.js'
import {
  buildActorHeaders,
  customersModuleRoot,
  deleteHandoverItemResultSchema,
  handoverChecklistItemSchema,
  handoverChecklistResponseSchema,
  type ActorRequestOptions,
  type CreateHandoverItemInput,
  type DeleteHandoverItemResult,
  type HandoverChecklistItem,
  type HandoverChecklistResponse,
  type InitializeHandoverChecklistInput,
  type UpdateHandoverItemInput,
} from './customers-schemas.js'
import { request } from '../../request.js'
import type { Runtime as ProjectsRuntime } from '../../runtime.js'

function engagementHandoverPath(
  organizationId: string,
  engagementId: string
): string {
  return `${customersModuleRoot(organizationId)}/engagements/${encodeURIComponent(engagementId)}/handover`
}

function handoverItemPath(organizationId: string, itemId: string): string {
  return `${customersModuleRoot(organizationId)}/handover/items/${encodeURIComponent(itemId)}`
}

/**
 * SDK client resource for Phase 07 handover checklist management and D19
 * vault-pointer-only credential items under `/x/customers`.
 */
export function createHandoverResource(runtime: ProjectsRuntime) {
  return {
    getChecklist(
      organizationId: string,
      engagementId: string,
      options: RequestOptions = {}
    ): Promise<Result<HandoverChecklistResponse>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: engagementHandoverPath(organizationId, engagementId),
          signal: options.signal,
        },
        handoverChecklistResponseSchema
      )
    },

    initializeChecklist(
      organizationId: string,
      engagementId: string,
      input: InitializeHandoverChecklistInput = {},
      options: RequestOptions = {}
    ): Promise<Result<HandoverChecklistResponse>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${engagementHandoverPath(organizationId, engagementId)}/initialize`,
          body: input ?? {},
          signal: options.signal,
        },
        handoverChecklistResponseSchema
      )
    },

    createItem(
      organizationId: string,
      engagementId: string,
      input: CreateHandoverItemInput,
      options: ActorRequestOptions = {}
    ): Promise<Result<HandoverChecklistItem>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${engagementHandoverPath(organizationId, engagementId)}/items`,
          body: input,
          headers: buildActorHeaders(options),
          signal: options.signal,
        },
        handoverChecklistItemSchema
      )
    },

    updateItem(
      organizationId: string,
      itemId: string,
      input: UpdateHandoverItemInput,
      options: ActorRequestOptions = {}
    ): Promise<Result<HandoverChecklistItem>> {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: handoverItemPath(organizationId, itemId),
          body: input,
          headers: buildActorHeaders(options),
          signal: options.signal,
        },
        handoverChecklistItemSchema
      )
    },

    deleteItem(
      organizationId: string,
      itemId: string,
      options: ActorRequestOptions = {}
    ): Promise<Result<DeleteHandoverItemResult>> {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: handoverItemPath(organizationId, itemId),
          headers: buildActorHeaders(options),
          signal: options.signal,
        },
        deleteHandoverItemResultSchema
      )
    },
  }
}

export type HandoverResource = ReturnType<typeof createHandoverResource>
