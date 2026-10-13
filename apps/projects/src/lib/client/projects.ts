'use client'

import type {
  Comment,
  CreateCustomFieldInput,
  CreateIssueInput,
  CreateMilestoneInput,
  CreateWorkItemTypeInput,
  CreateWorkflowStateInput,
  CustomField,
  Issue,
  Label,
  Milestone,
  MilestoneComment,
  MilestoneCustomFieldValue,
  MilestoneDetail,
  Project,
  UpdateProjectInput,
  SetCustomFieldValueInput,
  UpdateCustomFieldInput,
  UpdateIssueInput,
  UpdateMilestoneInput,
  UpdateWorkItemTypeInput,
  UpdateWorkflowStateInput,
  WorkItemType,
  WorkflowState,
} from '@876/projects/contracts'
import type { IssueSearchPage } from '@/types/issues'

import { request } from './request'

type CreateIssueParams = Omit<CreateIssueInput, 'creatorUserId'>
type UpdateIssueParams = Omit<
  UpdateIssueInput,
  'creatorUserId' | 'actorUserId'
> & {
  comment?: string | null
}
type SearchIssuesParams = {
  q: string
  projectId?: string
  startingAfter?: string
}
type CreateMilestoneParams = CreateMilestoneInput & {
  ownerUserId?: string | null
}
type UpdateMilestoneParams = UpdateMilestoneInput & {
  ownerUserId?: string | null
}

export const projectsClient = {
  update(projectId: string, params: UpdateProjectInput) {
    return request<Project>(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },
  create(params: { name: string; key?: string; description?: string | null }) {
    return request<Project>('/api/projects', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },
}

export const issuesClient = {
  retrieve(issueRef: string, signal?: AbortSignal) {
    return request<Issue>(`/api/issues/${encodeURIComponent(issueRef)}`, {
      signal,
    })
  },
  create(params: CreateIssueParams) {
    return request<Issue>('/api/issues', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },
  update(issueRef: string, params: UpdateIssueParams) {
    return request<Issue>(`/api/issues/${encodeURIComponent(issueRef)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },
  /**
   * One page of work items matching a typed query.
   *
   * The signal is the caller's: a picker aborts a query the user has already
   * typed past, so an older response cannot overwrite a newer one.
   */
  search(params: SearchIssuesParams, signal?: AbortSignal) {
    return request<IssueSearchPage>('/api/issues/search', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
      signal,
    })
  },
}

export const milestonesClient = {
  retrieve(milestoneId: string, signal?: AbortSignal) {
    return request<MilestoneDetail>(
      `/api/milestones/${encodeURIComponent(milestoneId)}`,
      { signal }
    )
  },
  create(params: CreateMilestoneParams) {
    return request<MilestoneDetail>('/api/milestones', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },
  update(milestoneId: string, params: UpdateMilestoneParams) {
    return request<MilestoneDetail>(
      `/api/milestones/${encodeURIComponent(milestoneId)}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
      }
    )
  },
  delete(milestoneId: string) {
    return request<{ object: string; id: string; deleted: true }>(
      `/api/milestones/${encodeURIComponent(milestoneId)}`,
      { method: 'DELETE' }
    )
  },
  clone(milestoneId: string, params: { key: string; name: string }) {
    return request<MilestoneDetail>(
      `/api/milestones/${encodeURIComponent(milestoneId)}/clone`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
      }
    )
  },
  comments: {
    create(milestoneId: string, body: string) {
      return request<MilestoneComment>(
        `/api/milestones/${encodeURIComponent(milestoneId)}/comments`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ body }),
        }
      )
    },
    update(milestoneId: string, commentId: string, body: string) {
      return request<MilestoneComment>(
        `/api/milestones/${encodeURIComponent(milestoneId)}/comments/${encodeURIComponent(commentId)}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ body }),
        }
      )
    },
    delete(milestoneId: string, commentId: string) {
      return request<{ object: string; id: string; deleted: true }>(
        `/api/milestones/${encodeURIComponent(milestoneId)}/comments/${encodeURIComponent(commentId)}`,
        { method: 'DELETE' }
      )
    },
  },
  customFields: {
    set(milestoneId: string, customFields: SetCustomFieldValueInput[]) {
      return request<MilestoneCustomFieldValue[]>(
        `/api/milestones/${encodeURIComponent(milestoneId)}/custom-fields`,
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ customFields }),
        }
      )
    },
  },
}

function createWorkStructureClient<T, TCreate, TUpdate = TCreate>(
  path: string
) {
  return {
    create(params: TCreate) {
      return request<T>(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
      })
    },
    update(id: string, params: TUpdate) {
      return request<T>(`${path}/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
      })
    },
    delete(id: string) {
      return request<{ object: string; id: string; deleted: true }>(
        `${path}/${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      )
    },
  }
}

export const workItemTypesClient = createWorkStructureClient<
  WorkItemType,
  CreateWorkItemTypeInput,
  UpdateWorkItemTypeInput
>('/api/work-item-types')

export const workflowStatesClient = createWorkStructureClient<
  WorkflowState,
  CreateWorkflowStateInput,
  UpdateWorkflowStateInput
>('/api/workflow-states')

export const customFieldsClient = createWorkStructureClient<
  CustomField,
  CreateCustomFieldInput,
  UpdateCustomFieldInput
>('/api/custom-fields')

export const labelsClient = {
  create(params: {
    name: string
    color?: string
    description?: string | null
  }) {
    return request<Label>('/api/labels', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },
}

export type CommentContentInput = {
  body?: string
  contentFormat?: 'markdown' | 'richdoc'
  content?: unknown
}

export const commentsClient = {
  create(params: { issueRef: string } & CommentContentInput) {
    return request<Comment>('/api/comments', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },
  update(
    commentId: string,
    params: { issueRef: string } & CommentContentInput
  ) {
    return request<Comment>(`/api/comments/${encodeURIComponent(commentId)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },
  delete(commentId: string, issueRef: string) {
    return request<{ object: string; id: string; deleted: true }>(
      `/api/comments/${encodeURIComponent(commentId)}?issueRef=${encodeURIComponent(issueRef)}`,
      { method: 'DELETE' }
    )
  },
}
