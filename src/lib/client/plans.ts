'use client'

import type {
  Plan,
  CreatePlanInput,
  UpdatePlanInput,
  DocumentLink,
  PlanWorkInput,
  PlanLineage,
  PlanSupersedeInput,
  PlanPageSummaryList,
  planDocumentSchema,
} from '@876/projects/contracts'
import { request } from './request.js'
import type { z } from 'zod'

function root(projectId: string) {
  return `/api/projects/${encodeURIComponent(projectId)}/plans`
}
export const plansClient = {
  documents: {
    get(projectId: string, planId: string, path: string) {
      const search = new URLSearchParams({ path })
      return request<z.infer<typeof planDocumentSchema>>(
        `${root(projectId)}/${encodeURIComponent(planId)}/documents/by-path?${search}`
      )
    },
  },
  supersede(
    projectId: string,
    successorId: string,
    input: Omit<PlanSupersedeInput, 'authorUserId' | 'authorExecutionId'>
  ) {
    return request<PlanLineage>(
      `${root(projectId)}/${encodeURIComponent(successorId)}/supersede`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
    )
  },
  retrieve(projectId: string, ref: string, signal?: AbortSignal) {
    return request<Plan>(`${root(projectId)}/${encodeURIComponent(ref)}`, {
      signal,
    })
  },
  createWork(projectId: string, ref: string, input: PlanWorkInput) {
    return request<Plan>(`${root(projectId)}/${encodeURIComponent(ref)}/work`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  create(projectId: string, input: CreatePlanInput) {
    return request<Plan>(root(projectId), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  update(projectId: string, ref: string, input: UpdatePlanInput) {
    return request<Plan>(`${root(projectId)}/${encodeURIComponent(ref)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  linksUpdate(projectId: string, ref: string, associations: DocumentLink[]) {
    return request<Plan>(
      `${root(projectId)}/${encodeURIComponent(ref)}/links`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ associations }),
      }
    )
  },
  developCapture(captureId: string, projectId: string) {
    return request<Plan>(
      `/api/captures/${encodeURIComponent(captureId)}/plan`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ projectId }),
      }
    )
  },
  summaries(
    projectId: string,
    query: {
      issueId?: string
      runId?: string
      startingAfter?: string
      limit?: number
    },
    signal?: AbortSignal
  ) {
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries(query))
      if (value !== undefined) search.set(key, String(value))
    return request<PlanPageSummaryList>(
      `${root(projectId)}/-/summaries?${search}`,
      { signal }
    )
  },
}
