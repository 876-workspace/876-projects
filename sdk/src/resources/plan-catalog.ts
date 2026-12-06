import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'
import {
  accountSubscriptionListSchema,
  accountSubscriptionSchema,
  accountSubscriptionWithHistorySchema,
  aiPlanListSchema,
  aiPlanResultSchema,
  aiPlanSchema,
  importAiPlansResultSchema,
  type CreateAccountSubscriptionInput,
  type ImportAiPlansInput,
  type ListAccountSubscriptionsQuery,
  type ListAiPlansQuery,
  type UpdateAccountSubscriptionInput,
  type UpdateAiPlanInput,
  type UpsertAiPlanInput,
} from '../plan-catalog.js'

type Base = (organizationId: string) => string

export function createAiPlansResource(runtime: Runtime, base: Base) {
  return {
    upsert(
      organizationId: string,
      body: UpsertAiPlanInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/ai-plans`,
          body,
          signal: options.signal,
        },
        aiPlanResultSchema
      )
    },
    import(
      organizationId: string,
      body: ImportAiPlansInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/ai-plans/import`,
          body,
          signal: options.signal,
        },
        importAiPlansResultSchema
      )
    },
    list(
      organizationId: string,
      query?: ListAiPlansQuery,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/ai-plans`,
          query: query as
            Record<string, string | number | boolean | undefined> | undefined,
          signal: options.signal,
        },
        aiPlanListSchema
      )
    },
    retrieve(
      organizationId: string,
      planId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/ai-plans/${encodeURIComponent(planId)}`,
          signal: options.signal,
        },
        aiPlanSchema
      )
    },
    update(
      organizationId: string,
      planId: string,
      body: UpdateAiPlanInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${base(organizationId)}/ai-plans/${encodeURIComponent(planId)}`,
          body,
          signal: options.signal,
        },
        aiPlanSchema
      )
    },
    retire(
      organizationId: string,
      planId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/ai-plans/${encodeURIComponent(planId)}/retire`,
          signal: options.signal,
        },
        aiPlanSchema
      )
    },
  }
}

export function createAccountSubscriptionsResource(
  runtime: Runtime,
  base: Base
) {
  return {
    create(
      organizationId: string,
      body: CreateAccountSubscriptionInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${base(organizationId)}/subscriptions`,
          body,
          signal: options.signal,
        },
        accountSubscriptionSchema
      )
    },
    list(
      organizationId: string,
      query?: ListAccountSubscriptionsQuery,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/subscriptions`,
          query: query as
            Record<string, string | number | boolean | undefined> | undefined,
          signal: options.signal,
        },
        accountSubscriptionListSchema
      )
    },
    retrieve(
      organizationId: string,
      subscriptionId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${base(organizationId)}/subscriptions/${encodeURIComponent(subscriptionId)}`,
          signal: options.signal,
        },
        accountSubscriptionWithHistorySchema
      )
    },
    update(
      organizationId: string,
      subscriptionId: string,
      body: UpdateAccountSubscriptionInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${base(organizationId)}/subscriptions/${encodeURIComponent(subscriptionId)}`,
          body,
          signal: options.signal,
        },
        accountSubscriptionSchema
      )
    },
  }
}
