import { credentialHeaders } from '../credential-headers'
import {
  planArtifactDetailSchema,
  planArtifactListSchema,
  planArtifactResolveSchema,
  planArtifactSchema,
  planArtifactUploadSessionSchema,
  planArtifactVersionSchema,
  type PlanArtifactCreateInput,
  type PlanArtifactUploadOpen,
  type PlanArtifactVersionCreateInput,
} from '../plan-artifacts'
import { request } from '../request'
import type { Runtime } from '../runtime'
import type { ClientError, RequestOptions, Result } from '../types'

export function createPlanArtifactsResource(runtime: Runtime) {
  function root(org: string, project: string) {
    return `/v1/organizations/${encodeURIComponent(org)}/projects/${encodeURIComponent(project)}/plan-artifacts`
  }
  function item(org: string, project: string, ref: string) {
    return `${root(org, project)}/${encodeURIComponent(ref)}`
  }
  function actorHeaders(actorUserId?: string) {
    return actorUserId ? { 'x-876-actor-user-id': actorUserId } : undefined
  }
  return {
    create(
      org: string,
      project: string,
      input: PlanArtifactCreateInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(org, project),
          body: input,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        planArtifactSchema
      )
    },
    list(
      org: string,
      project: string,
      query: { limit?: number; starting_after?: string } & RequestOptions = {}
    ) {
      const search = new URLSearchParams()
      if (query.limit !== undefined) search.set('limit', String(query.limit))
      if (query.starting_after !== undefined)
        search.set('starting_after', query.starting_after)
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(org, project)}?${search}`,
          agentSessionId: query.agentSessionId,
          signal: query.signal,
        },
        planArtifactListSchema
      )
    },
    retrieve(
      org: string,
      project: string,
      ref: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: item(org, project, ref),
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        planArtifactDetailSchema
      )
    },
    openUpload(
      org: string,
      project: string,
      ref: string,
      input: PlanArtifactUploadOpen,
      actorUserId?: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${item(org, project, ref)}/uploads`,
          body: input,
          headers: actorHeaders(actorUserId),
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        planArtifactUploadSessionSchema
      )
    },
    publishVersion(
      org: string,
      project: string,
      ref: string,
      input: PlanArtifactVersionCreateInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${item(org, project, ref)}/versions`,
          body: input,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        planArtifactVersionSchema
      )
    },
    resolve(
      org: string,
      project: string,
      ref: string,
      version: number,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${item(org, project, ref)}/versions/${version}`,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        planArtifactResolveSchema
      )
    },
    revoke(
      org: string,
      project: string,
      ref: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${item(org, project, ref)}/revoke`,
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        planArtifactSchema
      )
    },
    destroy(
      org: string,
      project: string,
      ref: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: item(org, project, ref),
          agentSessionId: options.agentSessionId,
          signal: options.signal,
        },
        planArtifactSchema
      )
    },
    /**
     * Reads exact version bytes for the same-origin embed proxy. Returns the
     * bytes with the header-delivered policy; Storage signed URLs never
     * leave the service boundary.
     */
    async readContent(
      org: string,
      project: string,
      ref: string,
      version: number,
      actorUserId?: string,
      options: RequestOptions = {}
    ): Promise<
      Result<{
        bytes: Uint8Array
        contentType: string
        contentSecurityPolicy: string
      }>
    > {
      const credential = await credentialHeaders(runtime)
      if (!credential || credential.error)
        return {
          data: null,
          error: {
            code: 'projects/not-configured',
            message: 'The Projects client is not configured.',
          } satisfies ClientError,
        }
      const response = await runtime.fetch(
        `${runtime.baseUrl}${item(org, project, ref)}/versions/${version}/content`,
        {
          method: 'GET',
          headers: {
            ...actorHeaders(actorUserId),
            ...credential.data,
            ...((options.agentSessionId ?? runtime.agentSessionId) ? { 'x-876-agent-session': options.agentSessionId ?? runtime.agentSessionId! } : {}),
            ...(runtime.requestId ? { 'x-request-id': runtime.requestId } : {}),
          },
          signal: options.signal,
        }
      )
      const contentType = response.headers.get('content-type') ?? ''
      if (!response.ok || !contentType.includes('text/html')) {
        const envelope = (await response.json().catch(() => null)) as {
          error?: ClientError
        } | null
        return {
          data: null,
          error: envelope?.error ?? {
            code: 'projects/invalid-response',
            message: 'The Projects service returned an invalid response.',
          },
        }
      }
      return {
        data: {
          bytes: new Uint8Array(await response.arrayBuffer()),
          contentType,
          contentSecurityPolicy:
            response.headers.get('content-security-policy') ?? '',
        },
        error: null,
      }
    },
  }
}
