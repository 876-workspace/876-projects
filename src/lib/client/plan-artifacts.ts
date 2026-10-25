'use client'

import type {
  PlanArtifact,
  PlanArtifactCreateInput,
  PlanArtifactDetail,
  PlanArtifactList,
  PlanArtifactResolve,
  PlanArtifactUploadOpen,
  PlanArtifactUploadSession,
  PlanArtifactVersion,
  PlanArtifactVersionCreateInput,
} from '@876/projects/contracts'
import { request } from './request.js'
import {
  putToSignedUrl,
  signedUploadFailure,
  type SignedPutResult,
} from './signed-upload.js'
import type { ClientResult } from '@/types/client'

function root(projectId: string) {
  return `/api/projects/${encodeURIComponent(projectId)}/plan-artifacts`
}
function item(projectId: string, ref: string) {
  return `${root(projectId)}/${encodeURIComponent(ref)}`
}

export function artifactContentUrl(
  projectId: string,
  ref: string,
  version: number
) {
  return `${item(projectId, ref)}/versions/${version}/content`
}

export const planArtifactsClient = {
  create(projectId: string, input: PlanArtifactCreateInput) {
    return request<PlanArtifact>(root(projectId), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  list(projectId: string, query?: { limit?: number; starting_after?: string }) {
    const search = new URLSearchParams()
    if (query?.limit !== undefined) search.set('limit', String(query.limit))
    if (query?.starting_after !== undefined)
      search.set('starting_after', query.starting_after)
    const suffix = search.size > 0 ? `?${search}` : ''
    return request<PlanArtifactList>(`${root(projectId)}${suffix}`)
  },
  retrieve(projectId: string, ref: string, signal?: AbortSignal) {
    return request<PlanArtifactDetail>(item(projectId, ref), { signal })
  },
  openUpload(projectId: string, ref: string, input: PlanArtifactUploadOpen) {
    return request<PlanArtifactUploadSession>(
      `${item(projectId, ref)}/uploads`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
    )
  },
  publishVersion(
    projectId: string,
    ref: string,
    input: PlanArtifactVersionCreateInput
  ) {
    return request<PlanArtifactVersion>(`${item(projectId, ref)}/versions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  resolve(projectId: string, ref: string, version: number) {
    return request<PlanArtifactResolve>(
      `${item(projectId, ref)}/versions/${version}`
    )
  },
  revoke(projectId: string, ref: string) {
    return request<PlanArtifact>(`${item(projectId, ref)}/revoke`, {
      method: 'POST',
    })
  },
  destroy(projectId: string, ref: string) {
    return request<PlanArtifact>(item(projectId, ref), { method: 'DELETE' })
  },

  /**
   * Publishes one source file as a new immutable version: session, signed
   * PUT, then server-verified publish. Abandoning the flow after the PUT
   * leaves an unverified private object for the Storage sweep — never a
   * public artifact, since completion is what creates the version.
   */
  async publishFile(params: {
    projectId: string
    artifactRef: string
    file: File
    fallbackText: string
    searchableSummary: string
    expectedVersion?: number
    onProgress?: (fraction: number) => void
  }): Promise<ClientResult<PlanArtifactVersion>> {
    const sessionResult = await planArtifactsClient.openUpload(
      params.projectId,
      params.artifactRef,
      {
        contentType: 'text/html',
        sizeBytes: params.file.size,
        fileName: params.file.name,
      }
    )
    if (sessionResult.error || !sessionResult.data)
      return {
        data: null,
        error: sessionResult.error ?? {
          code: 'storage/provider-error',
          message: 'The artifact upload could not be started.',
        },
      }

    let sent: SignedPutResult
    try {
      sent = await putToSignedUrl(
        sessionResult.data,
        params.file,
        params.onProgress
      )
    } catch {
      return {
        data: null,
        error: {
          code: 'storage/provider-error',
          message:
            'The file could not be sent to storage. Check your connection and try again.',
        },
      }
    }
    if (!sent.ok) return { data: null, error: signedUploadFailure(sent.status) }

    return planArtifactsClient.publishVersion(
      params.projectId,
      params.artifactRef,
      {
        uploadSessionId: sessionResult.data.sessionId,
        fallbackText: params.fallbackText,
        searchableSummary: params.searchableSummary,
        ...(params.expectedVersion === undefined
          ? {}
          : { expectedVersion: params.expectedVersion }),
      }
    )
  },
}
