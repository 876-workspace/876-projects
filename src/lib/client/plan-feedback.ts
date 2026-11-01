'use client'

import type {
  PlanFeedback,
  PlanFeedbackCreateInput,
  PlanFeedbackList,
  PlanFeedbackQuery,
  PlanFeedbackResolveInput,
} from '@876/projects/contracts'
import { request } from './request.js'
import type { ClientResult } from '@/types/client'

function root(projectId: string, planId: string) {
  return `/api/projects/${encodeURIComponent(projectId)}/plans/${encodeURIComponent(planId)}/feedback`
}

function resolveUrl(projectId: string, planId: string, feedbackId: string) {
  return `${root(projectId, planId)}/${encodeURIComponent(feedbackId)}/resolve`
}

export const planFeedbackClient = {
  create(
    projectId: string,
    planId: string,
    input: PlanFeedbackCreateInput
  ): Promise<ClientResult<PlanFeedback>> {
    return request<PlanFeedback>(root(projectId, planId), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  list(
    projectId: string,
    planId: string,
    query?: PlanFeedbackQuery,
    signal?: AbortSignal
  ): Promise<ClientResult<PlanFeedbackList>> {
    const search = new URLSearchParams()
    if (query?.revisionId !== undefined) {
      search.set('revisionId', query.revisionId)
    }
    const suffix = search.size > 0 ? `?${search.toString()}` : ''
    return request<PlanFeedbackList>(`${root(projectId, planId)}${suffix}`, {
      signal,
    })
  },
  resolve(
    projectId: string,
    planId: string,
    feedbackId: string,
    input: PlanFeedbackResolveInput
  ): Promise<ClientResult<PlanFeedback>> {
    return request<PlanFeedback>(resolveUrl(projectId, planId, feedbackId), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
}
