import 'server-only'

import { docsNavPageSchema, type DocsNavPage } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import {
  NETWORK_OFFLINE_ERROR,
  sendClientRequest,
} from '@876/projects/shared/core/client/index'
import { z } from 'zod'

import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { getAuthSession, isSignedSession } from '@/lib/auth/session'
import { getServiceCredential } from '@/lib/clients/credential'
import { projects } from '@/lib/clients/projects'
import { projectsApiUrl } from '@/lib/configuration'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

import {
  docsBulkPageIdsSchema,
  docsBulkPagesBodySchema,
  docsBulkPagesResultSchema,
  docsDeletePagesBodySchema,
  type DocsBulkAction,
  type DocsBulkError,
  type DocsBulkPagesResult,
} from './docs-bulk-contracts.js'

export type DocsBulkServerResult<T> =
  | { data: T; error: null }
  | { data: null; error: DocsBulkError }

const apiEnvelopeSchema = z.object({
  data: z.unknown().nullable(),
  error: z
    .object({
      code: z.string(),
      message: z.string(),
    })
    .nullable(),
})

const BULK_ERROR_STATUS: Readonly<Record<string, number>> = {
  'projects/docs-approval-forbidden': 403,
  'projects/unauthorized': 401,
  'projects/identity-unavailable': 503,
  'projects/not-configured': 503,
  'projects/invalid-request': 422,
  'projects/invalid-response': 502,
  'projects/unavailable': 502,
  'network/offline': 502,
}

export function docsBulkErrorStatus(code: string): number {
  return BULK_ERROR_STATUS[code] ?? projectsErrorStatus(code)
}

function docsRoot(orgId: string, projectId: string): string {
  return `/v1/organizations/${encodeURIComponent(orgId)}/projects/${encodeURIComponent(projectId)}/docs`
}

function parseEnvelope<T>(
  response: Awaited<ReturnType<typeof sendClientRequest>>,
  schema: z.ZodType<T>
): DocsBulkServerResult<T> {
  if (response.networkError)
    return { data: null, error: { ...NETWORK_OFFLINE_ERROR } }

  const envelope = apiEnvelopeSchema.safeParse(response.payload)
  if (!envelope.success)
    return {
      data: null,
      error: {
        code: 'projects/invalid-response',
        message: 'The Projects service returned an invalid response.',
      },
    }

  if (envelope.data.error)
    return {
      data: null,
      error: {
        code: envelope.data.error.code,
        message: envelope.data.error.message,
      },
    }

  const parsed = schema.safeParse(envelope.data.data)
  if (!response.ok || !parsed.success)
    return {
      data: null,
      error: {
        code: 'projects/invalid-response',
        message: 'The Projects service returned an invalid response.',
      },
    }

  return { data: parsed.data, error: null }
}

/**
 * Lists Docs pages for a maintainer.
 *
 * When `includeArchived` is false, delegates to the existing typed SDK call
 * (`projects.docs.pages`). When `includeArchived` is true, issues the matching
 * Phase 3a `GET /docs/pages?includeArchived=true` request with the first-party
 * service credential and an attested `x-actor-membership-id`, failing closed if
 * the caller's organization membership cannot be resolved.
 */
export async function listMaintainerDocsPages(input: {
  orgId: string
  projectId: string
  userId: string
  includeArchived?: boolean
  signal?: AbortSignal
}): Promise<DocsBulkServerResult<DocsNavPage[]>> {
  if (!input.includeArchived) {
    const result = await projects.docs.pages(input.orgId, input.projectId, {
      signal: input.signal,
    })
    if (result.error)
      return {
        data: null,
        error: { code: result.error.code, message: result.error.message },
      }
    return { data: result.data, error: null }
  }

  const membershipId = await resolveTeamActorMembershipId(
    input.orgId,
    input.userId
  )
  if (!membershipId)
    return {
      data: null,
      error: {
        code: 'projects/identity-unavailable',
        message: 'Your organization membership could not be verified.',
      },
    }

  const credential = await getServiceCredential().headersFor('projects')
  if (credential.error)
    return {
      data: null,
      error: {
        code: 'projects/not-configured',
        message: 'The Projects service is not configured.',
      },
    }

  const response = await sendClientRequest(
    { baseUrl: projectsApiUrl(), fetch: globalThis.fetch },
    {
      method: 'GET',
      path: `${docsRoot(input.orgId, input.projectId)}/pages`,
      query: { includeArchived: true },
      headers: {
        ...credential.data,
        'x-actor-membership-id': membershipId,
      },
      signal: input.signal,
    }
  )

  return parseEnvelope(response, z.array(docsNavPageSchema))
}

/**
 * Runs one Phase 3a bulk Docs page mutation (`archive`, `restore`, or `delete`)
 * against the Projects API using the signed-in maintainer's own bearer access
 * token — never the service credential — matching `POST /docs/pages/:ref/approve`.
 */
export async function runBulkDocsPageAction(input: {
  orgId: string
  projectId: string
  action: DocsBulkAction
  pageIds: readonly string[]
  confirm?: boolean
  accessToken: string
  signal?: AbortSignal
}): Promise<DocsBulkServerResult<DocsBulkPagesResult>> {
  if (!input.accessToken.trim())
    return {
      data: null,
      error: { code: 'projects/unauthorized', message: 'Unauthorized.' },
    }

  if (input.action === 'delete' && input.confirm !== true)
    return {
      data: null,
      error: {
        code: 'projects/invalid-request',
        message: 'Permanent page deletion requires confirm: true.',
      },
    }

  const parsedIds = docsBulkPageIdsSchema.safeParse(input.pageIds)
  if (!parsedIds.success)
    return {
      data: null,
      error: {
        code: 'projects/invalid-request',
        message:
          parsedIds.error.issues[0]?.message ??
          'Select between 1 and 100 pages per request.',
      },
    }

  const body =
    input.action === 'delete'
      ? { pageIds: parsedIds.data, confirm: true as const }
      : { pageIds: parsedIds.data }

  const response = await sendClientRequest(
    { baseUrl: projectsApiUrl(), fetch: globalThis.fetch },
    {
      method: 'POST',
      path: `${docsRoot(input.orgId, input.projectId)}/pages/${input.action}`,
      body,
      headers: { authorization: `Bearer ${input.accessToken}` },
      retry: false,
      signal: input.signal,
    }
  )

  return parseEnvelope(response, docsBulkPagesResultSchema)
}

/**
 * Shared Pattern-A route handler for `POST /api/projects/:projectId/docs/pages/{archive|restore|delete}`.
 * Authorizes `docs.maintain`, validates the payload (max 100 IDs; `confirm: true` on delete),
 * and forwards using the signed-in person's session access token.
 */
export async function handleBulkDocsActionRoute(
  action: DocsBulkAction,
  request: Request,
  context: { params: Promise<{ projectId: string }> }
): Promise<Response> {
  const auth = await requireApiAccess({
    module: 'documentation',
    permission: 'docs.maintain',
  })
  if (auth.response) return auth.response

  const rawBody: unknown = await request.json().catch(() => null)
  const schema =
    action === 'delete' ? docsDeletePagesBodySchema : docsBulkPagesBodySchema
  const parsed = schema.safeParse(rawBody)
  if (!parsed.success)
    return apiJson(
      {
        data: null,
        error: {
          code: 'projects/invalid-request',
          message:
            parsed.error.issues[0]?.message ??
            (action === 'delete'
              ? 'Provide 1 to 100 page IDs and confirm: true.'
              : 'Provide 1 to 100 page IDs.'),
        },
      },
      { status: 422 }
    )

  const session = await getAuthSession()
  if (!isSignedSession(session) || !session.accessToken)
    return apiJson(
      {
        data: null,
        error: { code: 'projects/unauthorized', message: 'Unauthorized.' },
      },
      { status: 401 }
    )

  const { projectId } = await context.params
  const result = await runBulkDocsPageAction({
    orgId: auth.orgId,
    projectId,
    action,
    pageIds: parsed.data.pageIds,
    confirm: action === 'delete' ? true : undefined,
    accessToken: session.accessToken,
    signal: request.signal,
  })

  return apiJson(result, {
    status: result.error ? docsBulkErrorStatus(result.error.code) : 200,
  })
}
