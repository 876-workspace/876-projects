'use client'

import type {
  Comment,
  BulkUpdateIssuesInput,
  CreateCustomFieldInput,
  CreateIssueInput,
  CreateSubIssuesInput,
  CreateGoalInput,
  CreateWorkItemTypeInput,
  CreateWorkflowStateInput,
  CustomField,
  Issue,
  Label,
  LabelList,
  GoalComment,
  GoalCustomFieldValue,
  GoalDetail,
  Deleted,
  MarkDuplicateInput,
  MarkDuplicateResult,
  Project,
  ReorderIssueInput,
  ReorderIssueResult,
  UpdateProjectInput,
  SetCustomFieldValueInput,
  UpdateCustomFieldInput,
  UpdateIssueInput,
  UpdateLabelInput,
  UpdateGoalInput,
  UpdateWorkItemTypeInput,
  UpdateWorkflowStateInput,
  WorkItemType,
  WorkflowState,
} from '@876/projects/contracts'
import type { IssueSearchPage } from '@/types/issues'

import { request } from './request.js'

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
type CreateGoalParams = CreateGoalInput & {
  ownerUserId?: string | null
}
type UpdateGoalParams = UpdateGoalInput & {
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
  bulkUpdate(params: BulkUpdateIssuesInput) {
    return request<{ object: 'list'; data: Issue[] }>('/api/issues/bulk', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },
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
  createSubIssues(issueRef: string, titles: string[]) {
    const input: CreateSubIssuesInput = { titles }
    return request<Issue[]>(
      `/api/issues/${encodeURIComponent(issueRef)}/sub-issues`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
    )
  },
  reorder(issueRef: string, params: ReorderIssueInput) {
    return request<ReorderIssueResult>(
      `/api/issues/${encodeURIComponent(issueRef)}/reorder`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
      }
    )
  },
  markDuplicate(issueRef: string, params: MarkDuplicateInput) {
    return request<MarkDuplicateResult>(
      `/api/issues/${encodeURIComponent(issueRef)}/mark-duplicate`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
      }
    )
  },
  update(issueRef: string, params: UpdateIssueParams) {
    return request<Issue>(`/api/issues/${encodeURIComponent(issueRef)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },
  archive(issueRef: string) {
    return request<Issue>(
      `/api/issues/${encodeURIComponent(issueRef)}/archive`,
      { method: 'POST' }
    )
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

export const goalsClient = {
  listOpenForProject(projectId: string, signal?: AbortSignal) {
    const query = new URLSearchParams({ projectId })
    return request<Pick<GoalDetail, 'id' | 'name'>[]>(`/api/goals?${query}`, { signal })
  },
  retrieve(goalId: string, signal?: AbortSignal) {
    return request<GoalDetail>(`/api/goals/${encodeURIComponent(goalId)}`, {
      signal,
    })
  },
  create(params: CreateGoalParams) {
    return request<GoalDetail>('/api/goals', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },
  update(goalId: string, params: UpdateGoalParams) {
    return request<GoalDetail>(`/api/goals/${encodeURIComponent(goalId)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },
  delete(goalId: string) {
    return request<{ object: string; id: string; deleted: true }>(
      `/api/goals/${encodeURIComponent(goalId)}`,
      { method: 'DELETE' }
    )
  },
  clone(goalId: string, params: { key: string; name: string }) {
    return request<GoalDetail>(
      `/api/goals/${encodeURIComponent(goalId)}/clone`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
      }
    )
  },
  comments: {
    create(goalId: string, body: string) {
      return request<GoalComment>(
        `/api/goals/${encodeURIComponent(goalId)}/comments`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ body }),
        }
      )
    },
    update(goalId: string, commentId: string, body: string) {
      return request<GoalComment>(
        `/api/goals/${encodeURIComponent(goalId)}/comments/${encodeURIComponent(commentId)}`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ body }),
        }
      )
    },
    delete(goalId: string, commentId: string) {
      return request<{ object: string; id: string; deleted: true }>(
        `/api/goals/${encodeURIComponent(goalId)}/comments/${encodeURIComponent(commentId)}`,
        { method: 'DELETE' }
      )
    },
  },
  customFields: {
    set(goalId: string, customFields: SetCustomFieldValueInput[]) {
      return request<GoalCustomFieldValue[]>(
        `/api/goals/${encodeURIComponent(goalId)}/custom-fields`,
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
  list() {
    return request<LabelList>('/api/labels')
  },
  create(params: {
    name: string
    color?: string
    description?: string | null
    parentId?: string | null
    isGroup?: boolean
  }) {
    return request<Label>('/api/labels', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },
  update(
    labelId: string,
    params: UpdateLabelInput,
    options: { resolve?: 'keep-latest' } = {}
  ) {
    return request<Label>(
      `/api/labels/${encodeURIComponent(labelId)}${
        options.resolve ? `?resolve=${options.resolve}` : ''
      }`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
      }
    )
  },
  delete(labelId: string) {
    return request<Deleted>(`/api/labels/${encodeURIComponent(labelId)}`, {
      method: 'DELETE',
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
