'use client'

import type {
  Plan,
  CreatePlanInput,
  UpdatePlanInput,
  DocumentLink,
  PlanWorkInput,
} from '@876/projects/contracts'
import { request } from './request'

function root(projectId: string) {
  return `/api/projects/${encodeURIComponent(projectId)}/plans`
}
export const plansClient = {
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
}
