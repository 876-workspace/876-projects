import type { RequestOptions, Result } from '../../types.js'
import {
  customersModuleRoot,
  renewalsListResponseSchema,
  type RenewalReminderKind,
  type RenewalsListResponse,
} from './customers-schemas.js'
import { request } from '../../request.js'
import type { Runtime as ProjectsRuntime } from '../../runtime.js'

export type ListRenewalsInput = {
  engagementId?: string
  billingCustomerId?: string
  kind?: RenewalReminderKind
  withinDays?: number
  includeExpired?: boolean
  limit?: number
  offset?: number
}

export type ListEngagementRenewalsInput = Omit<
  ListRenewalsInput,
  'engagementId'
>

/**
 * SDK client resource for Phase 07 draft-only agreement and warranty renewal
 * reminders (never auto-sends notifications).
 */
export function createRenewalsResource(runtime: ProjectsRuntime) {
  return {
    list(
      organizationId: string,
      query?: ListRenewalsInput,
      options: RequestOptions = {}
    ): Promise<Result<RenewalsListResponse>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${customersModuleRoot(organizationId)}/renewals`,
          query,
          signal: options.signal,
        },
        renewalsListResponseSchema
      )
    },

    listForEngagement(
      organizationId: string,
      engagementId: string,
      query?: ListEngagementRenewalsInput,
      options: RequestOptions = {}
    ): Promise<Result<RenewalsListResponse>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${customersModuleRoot(organizationId)}/engagements/${encodeURIComponent(engagementId)}/renewals`,
          query,
          signal: options.signal,
        },
        renewalsListResponseSchema
      )
    },
  }
}

export type RenewalsResource = ReturnType<typeof createRenewalsResource>
