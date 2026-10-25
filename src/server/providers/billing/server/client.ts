import { resolveClientBaseUrl } from '@876/projects/shared/core/client/index'
import { z } from 'zod'

import { sendRequest } from '../transport.js'
import { BillingDashboardSchema } from '@876/projects/shared/billing/types/dashboard.schema'
import type { BillingDashboard } from '@876/projects/shared/billing/types/dashboard'
import { CreditNoteSchema } from '@876/projects/shared/billing/types/credit-note.schema'
import type { CreditNote } from '@876/projects/shared/billing/types/credit-note'
import { MemberAccessSchema, MemberListSchema } from '@876/projects/shared/billing/types/member.schema'
import type {
  Member,
  MemberAccess,
  MemberAccessResolveParams,
} from '@876/projects/shared/billing/types/member'
import type { Tenant, TenantListParams } from '@876/projects/shared/billing/types/tenant'
import { TenantListSchema } from '@876/projects/shared/billing/types/tenant.schema'
import type {
  BillingServerClientOptions,
  BillingServerRequest,
  BillingServerResult,
} from '@876/projects/shared/billing/types/server'

function resolveBaseUrl(baseUrl?: string): string {
  const configured = resolveClientBaseUrl(baseUrl, [
    'BILLING_API_URL',
    'BILLING_URL',
  ])

  return (configured ?? 'http://localhost:4004').replace(/\/$/, '')
}

/**
 * The Billing API's `/ready` probe is deliberately outside the `{data,error}`
 * envelope — the platform readiness checker
 * (`scripts/check-worker-readiness.mjs`) reads its top-level `status`. So it is
 * parsed as a bare object here, never through the envelope-enforcing transport.
 * Unknown fields (`service`, `migration`, `writer`) are ignored.
 */
const billingReadinessSchema = z.object({
  object: z.literal('readiness'),
  status: z.string(),
})

export type BillingReadiness = z.infer<typeof billingReadinessSchema>

/** Creates a server-only transport for transitional Billing API projections. */
export function create876BillingServerClient(
  options: BillingServerClientOptions
) {
  const baseUrl = resolveBaseUrl(options.baseUrl)

  const BILLING_AUDIENCE = 'billing' as const

  const ADMIN_NOT_CONFIGURED = {
    code: 'billing/admin-not-configured',
    message: 'Billing synchronization is not configured.',
  }

  async function serviceHeaders(): Promise<
    | { headers: Record<string, string>; error: null }
    | { headers: null; error: { code: string; message: string } }
  > {
    if (!('credential' in options) || !options.credential)
      return { headers: null, error: ADMIN_NOT_CONFIGURED }
    const credential = await options.credential.headersFor(BILLING_AUDIENCE)
    if (credential.error)
      return { headers: null, error: ADMIN_NOT_CONFIGURED }
    return {
      headers: {
        ...credential.data,
        ...(options.requestId ? { 'x-request-id': options.requestId } : {}),
      },
      error: null,
    }
  }

  return {
    async request<T = unknown>(
      request: BillingServerRequest
    ): Promise<BillingServerResult<T>> {
      const fetch = options.fetch ?? globalThis.fetch.bind(globalThis)
      const requestIdHeaders: Record<string, string> = options.requestId
        ? { 'x-request-id': options.requestId }
        : {}
      if ('accessToken' in options && options.accessToken)
        return sendRequest(
          {
            baseUrl,
            fetch,
            headers: {
              authorization: `Bearer ${options.accessToken}`,
              ...('organizationId' in options && options.organizationId
                ? { 'x-billing-organization-id': options.organizationId }
                : {}),
              ...requestIdHeaders,
            },
          },
          { ...request, method: request.method ?? 'GET' },
          z.unknown()
        ) as Promise<BillingServerResult<T>>
      if ('credential' in options && options.credential) {
        const service = await serviceHeaders()
        if (service.error)
          return { data: null, error: service.error }
        return sendRequest(
          { baseUrl, fetch, headers: service.headers },
          { ...request, method: request.method ?? 'GET' },
          z.unknown()
        ) as Promise<BillingServerResult<T>>
      }
      return sendRequest(
        { baseUrl, fetch, headers: requestIdHeaders },
        { ...request, method: request.method ?? 'GET' },
        z.unknown()
      ) as Promise<BillingServerResult<T>>
    },

    /**
     * Finance-member projections.
     *
     * These join workspace grants with identity, so they are service-credential
     * routes rather than tenant ones and live here instead of on the session
     * client. They are typed so a host reads `members.resolve(...)` rather
     * than hand-writing an internal projection path — three apps had copies of
     * those strings.
     */
    members: {
      /** Lists the explicit grants in one workspace. */
      async list(tenantId: string): Promise<BillingServerResult<Member[]>> {
        const service = await serviceHeaders()
        if (service.error) return { data: null, error: service.error }
        return sendRequest(
          {
            baseUrl,
            fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
            headers: service.headers,
          },
          {
            method: 'GET',
            path: `/internal/projections/tenants/${encodeURIComponent(tenantId)}/members`,
          },
          MemberListSchema
        ) as Promise<BillingServerResult<Member[]>>
      },

      /**
       * Resolves one account's effective access, falling back to the role its
       * 876 organization membership implies when it holds no explicit grant.
       * Resolves to `null` when neither applies — that is "no access", not an
       * error.
       */
      async resolve(
        params: MemberAccessResolveParams
      ): Promise<BillingServerResult<MemberAccess | null>> {
        const service = await serviceHeaders()
        if (service.error) return { data: null, error: service.error }
        return sendRequest(
          {
            baseUrl,
            fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
            headers: service.headers,
          },
          {
            method: 'POST',
            path: '/internal/projections/member-access',
            body: params,
          },
          MemberAccessSchema
        ) as Promise<BillingServerResult<MemberAccess | null>>
      },
    },

    /**
     * Billing workspace projections.
     *
     * The roster lookup joins workspace rows, so it is a service-credential route
     * rather than a tenant one and lives here instead of on the session
     * client. Retrieval by organization ID is already typed on the
     * integration client (`organizations.retrieve`); retrieval by slug has no
     * server route, so only `list` is exposed here.
     */
    tenants: {
      /** Resolves Billing workspaces for up to 100 platform organizations. */
      async list(
        params: TenantListParams
      ): Promise<BillingServerResult<Tenant[]>> {
        const service = await serviceHeaders()
        if (service.error) return { data: null, error: service.error }
        return sendRequest(
          {
            baseUrl,
            fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
            headers: service.headers,
          },
          {
            method: 'POST',
            path: '/internal/projections/tenants',
            body: params,
          },
          TenantListSchema
        ) as Promise<BillingServerResult<Tenant[]>>
      },
    },

    /**
     * Billing dashboard projection.
     *
     * A read-only rollup over one workspace's subscriptions, invoices,
     * receipts, and receivables. Internal-key route; lives here instead of on
     * the session client.
     */
    dashboard: {
      /** Retrieves the dashboard projection for one workspace. */
      async overview(
        tenantId: string
      ): Promise<BillingServerResult<BillingDashboard>> {
        const service = await serviceHeaders()
        if (service.error) return { data: null, error: service.error }
        return sendRequest(
          {
            baseUrl,
            fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
            headers: service.headers,
          },
          {
            method: 'GET',
            path: `/internal/projections/tenants/${encodeURIComponent(tenantId)}/dashboard`,
          },
          BillingDashboardSchema
        ) as Promise<BillingServerResult<BillingDashboard>>
      },
    },

    /**
     * Credit-note projections.
     *
     * Single-read has no tenant route — list/create/apply/void are the only
     * tenant credit-note operations — so retrieval goes through the
     * service-credential projection, like the finance-member projections above.
     */
    creditNotes: {
      /** Retrieves one workspace credit note with its lines and allocations. */
      async retrieve(
        tenantId: string,
        creditNoteId: string
      ): Promise<BillingServerResult<CreditNote>> {
        const service = await serviceHeaders()
        if (service.error) return { data: null, error: service.error }
        return sendRequest(
          {
            baseUrl,
            fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
            headers: service.headers,
          },
          {
            method: 'GET',
            path: `/internal/projections/tenants/${encodeURIComponent(tenantId)}/credit-notes/${encodeURIComponent(creditNoteId)}`,
          },
          CreditNoteSchema
        ) as Promise<BillingServerResult<CreditNote>>
      },
    },

    /**
     * Probes the Billing API's bare `/ready` endpoint. This does NOT use the
     * enveloped `request()` above — `/ready` returns a bare readiness object,
     * not a `{data,error}` envelope, so routing it through the transport would
     * always fail envelope validation. Throws on a non-2xx response or an
     * unrecognized body.
     */
    async readiness(): Promise<BillingReadiness> {
      const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis)

      const response = await fetchImpl(`${baseUrl}/ready`, { method: 'GET' })
      const payload = (await response.json().catch(() => null)) as unknown

      const parsed = billingReadinessSchema.safeParse(payload)
      if (!response.ok || !parsed.success)
        throw new Error('The Billing service returned an invalid response.')

      return parsed.data
    },
  }
}

export type BillingServerClient = ReturnType<
  typeof create876BillingServerClient
>
