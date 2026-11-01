'use client'

import type {
  Label,
  Project,
  ResourcePin,
  StatusUpdate,
  StatusUpdateComment,
  UpdateProjectInput,
} from '@876/projects/contracts'
import type {
  ProgressDimension,
  ProjectProgressDrilldown,
  ProjectProgressHistory,
} from '@876/projects/project-progress'

import { request } from '@/lib/client/request'

const json = { 'content-type': 'application/json' }
const base = (projectId: string) =>
  `/api/projects/${encodeURIComponent(projectId)}`

export type ProjectPatch = Omit<
  UpdateProjectInput,
  | 'identity'
  | 'identityObservation'
  | 'refreshIdentity'
  | 'key'
  | 'customerId'
  | 'defaultWorkItemTypeId'
  | 'position'
  | 'health'
>

export type UpdateContentInput = {
  health: 'on-track' | 'at-risk' | 'off-track'
  body: string
  contentFormat?: 'markdown'
}

/** Browser adapter over the Project BFF routes. */
export const projectOverviewClient = {
  patch(projectId: string, patch: ProjectPatch) {
    return request<Project>(base(projectId), {
      method: 'PATCH',
      headers: json,
      body: JSON.stringify(patch),
    })
  },
  setLabels(
    projectId: string,
    labelIds: readonly string[],
    expectedRevision?: number
  ) {
    return request<{ data: Label[] }>(`${base(projectId)}/labels`, {
      method: 'PUT',
      headers: json,
      body: JSON.stringify({ labelIds, expectedRevision }),
    })
  },
  postUpdate(projectId: string, input: UpdateContentInput) {
    return request<StatusUpdate>(`${base(projectId)}/updates`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify(input),
    })
  },
  editUpdate(
    projectId: string,
    updateId: string,
    input: Partial<UpdateContentInput>
  ) {
    return request<StatusUpdate>(
      `${base(projectId)}/updates/${encodeURIComponent(updateId)}`,
      { method: 'PATCH', headers: json, body: JSON.stringify(input) }
    )
  },
  deleteUpdate(projectId: string, updateId: string) {
    return request<unknown>(
      `${base(projectId)}/updates/${encodeURIComponent(updateId)}`,
      { method: 'DELETE' }
    )
  },
  publishUpdate(projectId: string, updateId: string) {
    return request<StatusUpdate>(
      `${base(projectId)}/updates/${encodeURIComponent(updateId)}/publish`,
      { method: 'POST' }
    )
  },
  listComments(projectId: string, updateId: string) {
    return request<{ data: StatusUpdateComment[] }>(
      `${base(projectId)}/updates/${encodeURIComponent(updateId)}/comments`
    )
  },
  postComment(projectId: string, updateId: string, body: string) {
    return request<StatusUpdateComment>(
      `${base(projectId)}/updates/${encodeURIComponent(updateId)}/comments`,
      { method: 'POST', headers: json, body: JSON.stringify({ body }) }
    )
  },
  pinLink(projectId: string, url: string, title?: string) {
    return request<ResourcePin>(`${base(projectId)}/resource-pins`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ kind: 'external-link', url, title }),
    })
  },
  pinRecord(
    projectId: string,
    targetType: 'issue' | 'goal' | 'project' | 'plan' | 'software-entity',
    targetId: string
  ) {
    return request<ResourcePin>(`${base(projectId)}/resource-pins`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ kind: 'internal', targetType, targetId }),
    })
  },
  movePin(projectId: string, pinId: string, position: number) {
    return request<ResourcePin>(
      `${base(projectId)}/resource-pins/${encodeURIComponent(pinId)}`,
      { method: 'PATCH', headers: json, body: JSON.stringify({ position }) }
    )
  },
  removePin(projectId: string, pinId: string) {
    return request<unknown>(
      `${base(projectId)}/resource-pins/${encodeURIComponent(pinId)}`,
      { method: 'DELETE' }
    )
  },
  drilldown(projectId: string, dimension: ProgressDimension, bucket?: string) {
    const query = bucket ? `?bucket=${encodeURIComponent(bucket)}` : ''
    return request<ProjectProgressDrilldown>(
      `${base(projectId)}/progress/${dimension}${query}`
    )
  },
  history(projectId: string, days = 30) {
    return request<ProjectProgressHistory>(
      `${base(projectId)}/progress/history?days=${days}`
    )
  },
}
