'use client'

import type {
  ClientGrant,
  Discussion,
  DiscussionPost,
  NotificationKind,
  NotificationPreferences,
  ReactionToggleResult,
  Subscription,
  ToggleReactionInput,
} from '@876/projects'

import { request } from './request.js'

import type { FollowSubjectType } from '@/types/collaboration'

function followPath(subjectType: FollowSubjectType, subjectId: string): string {
  if (subjectType === 'project')
    return `/api/projects/${encodeURIComponent(subjectId)}/follow`
  if (subjectType === 'goal')
    return `/api/goals/${encodeURIComponent(subjectId)}/follow`
  return `/api/issues/${encodeURIComponent(subjectId)}/follow`
}

export const followsClient = {
  setFollowed(
    subjectType: FollowSubjectType,
    subjectId: string,
    following: boolean
  ) {
    return request<{ following: boolean }>(followPath(subjectType, subjectId), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ following }),
    })
  },
}

export const discussionsClient = {
  create(
    projectId: string,
    params: { title?: string; body: string; requestId?: string }
  ) {
    return request<Discussion>(
      `/api/projects/${encodeURIComponent(projectId)}/discussions`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
      }
    )
  },
  update(
    projectId: string,
    discussionId: string,
    params: { title?: string; pinned?: boolean; locked?: boolean }
  ) {
    return request<Discussion>(
      `/api/projects/${encodeURIComponent(projectId)}/discussions/${encodeURIComponent(discussionId)}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
      }
    )
  },
  remove(projectId: string, discussionId: string) {
    return request<{ object: string; id: string; deleted: boolean }>(
      `/api/projects/${encodeURIComponent(projectId)}/discussions/${encodeURIComponent(discussionId)}`,
      { method: 'DELETE' }
    )
  },
  reply(
    projectId: string,
    discussionId: string,
    params: {
      requestId?: string
      body?: string
      contentFormat?: 'markdown' | 'richdoc'
      content?: unknown
    }
  ) {
    return request<DiscussionPost>(
      `/api/projects/${encodeURIComponent(projectId)}/discussions/${encodeURIComponent(discussionId)}/posts`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
      }
    )
  },
  setClientVisible(
    projectId: string,
    discussionId: string,
    clientVisible: boolean
  ) {
    return request<{ object: string; id: string; clientVisible: boolean }>(
      `/api/projects/${encodeURIComponent(projectId)}/discussions/${encodeURIComponent(discussionId)}/visibility`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clientVisible }),
      }
    )
  },
}

export const clientGrantsClient = {
  invite(
    projectId: string,
    params: {
      userId: string
      allowComments?: boolean
      allowDiscussions?: boolean
      allowFiles?: boolean
      allowTime?: boolean
      allowInvoices?: boolean
    }
  ) {
    return request<ClientGrant>(
      `/api/projects/${encodeURIComponent(projectId)}/client-grants`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
      }
    )
  },
  revoke(projectId: string, grantId: string) {
    return request<ClientGrant>(
      `/api/projects/${encodeURIComponent(projectId)}/client-grants/${encodeURIComponent(grantId)}/revoke`,
      { method: 'POST' }
    )
  },
  searchMembers(projectId: string, query: string, signal?: AbortSignal) {
    const search = new URLSearchParams({ q: query })
    return request<{ userId: string; label: string }[]>(
      `/api/projects/${encodeURIComponent(projectId)}/members?${search.toString()}`,
      { signal }
    )
  },
}

export const visibilityClient = {
  setIssueVisibility(issueRef: string, clientVisible: boolean) {
    return request<{ object: string; id: string; clientVisible: boolean }>(
      `/api/issues/${encodeURIComponent(issueRef)}/visibility`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clientVisible }),
      }
    )
  },
  setGoalVisibility(goalId: string, clientVisible: boolean) {
    return request<{ object: string; id: string; clientVisible: boolean }>(
      `/api/goals/${encodeURIComponent(goalId)}/visibility`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clientVisible }),
      }
    )
  },
  setIssueCommentVisibility(
    issueRef: string,
    commentId: string,
    clientVisible: boolean
  ) {
    return request<{ object: string; id: string; clientVisible: boolean }>(
      `/api/issues/${encodeURIComponent(issueRef)}/comments/${encodeURIComponent(commentId)}/visibility`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clientVisible }),
      }
    )
  },
  setGoalCommentVisibility(
    goalId: string,
    commentId: string,
    clientVisible: boolean
  ) {
    return request<{ object: string; id: string; clientVisible: boolean }>(
      `/api/goals/${encodeURIComponent(goalId)}/comments/${encodeURIComponent(commentId)}/visibility`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ clientVisible }),
      }
    )
  },
}

const json = { 'content-type': 'application/json' }

export const reactionsClient = {
  toggle(input: ToggleReactionInput) {
    return request<ReactionToggleResult>('/api/reactions/toggle', {
      method: 'POST',
      headers: json,
      body: JSON.stringify(input),
    })
  },
}

function subscriptionPath(
  subjectType: 'project' | 'work-item',
  subjectId: string
) {
  const resource = subjectType === 'project' ? 'projects' : 'issues'
  return `/api/${resource}/${encodeURIComponent(subjectId)}/subscription`
}

export const subscriptionsClient = {
  get(subjectType: 'project' | 'work-item', subjectId: string) {
    return request<Subscription>(subscriptionPath(subjectType, subjectId))
  },
  set(
    subjectType: 'project' | 'work-item',
    subjectId: string,
    subscribed: boolean
  ) {
    return request<Subscription>(subscriptionPath(subjectType, subjectId), {
      method: subscribed ? 'PUT' : 'DELETE',
    })
  },
}

export const notificationPreferencesClient = {
  get() {
    return request<NotificationPreferences>('/api/notification-preferences')
  },
  update(kinds: Partial<Record<NotificationKind, boolean>>) {
    return request<NotificationPreferences>('/api/notification-preferences', {
      method: 'PUT',
      headers: json,
      body: JSON.stringify({ kinds }),
    })
  },
}
