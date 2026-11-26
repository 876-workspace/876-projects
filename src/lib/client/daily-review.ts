'use client'

import type {
  BehaviourChange,
  BehaviourChangeSurpriseInput,
  BehaviourChangeSurpriseResult,
  DailyReviewDeferResult,
  DocsPageReadRecord,
  DocsStopGeneratingResult,
} from '@876/projects/contracts'
import { request } from './request.js'

export const dailyReviewClient = {
  markChangeReviewed(
    projectId: string,
    changeId: string,
    reviewed = true
  ) {
    return request<BehaviourChange>(
      `/api/projects/${encodeURIComponent(projectId)}/behaviour-changes/${encodeURIComponent(changeId)}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ reviewed }),
      }
    )
  },
  markChangeSurprised(
    projectId: string,
    changeId: string,
    input: BehaviourChangeSurpriseInput = {}
  ) {
    return request<BehaviourChangeSurpriseResult>(
      `/api/projects/${encodeURIComponent(projectId)}/behaviour-changes/${encodeURIComponent(changeId)}/surprise`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
    )
  },
  deferQuestion(statementId: string, date?: string) {
    return request<DailyReviewDeferResult>(
      `/api/daily-review/questions/${encodeURIComponent(statementId)}/defer`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(date ? { date } : {}),
      }
    )
  },
  stopGeneratingPageKind(projectId: string, kind: string, stop = true) {
    return request<DocsStopGeneratingResult>(
      `/api/projects/${encodeURIComponent(projectId)}/docs/page-reads/stop-generating`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind, stop }),
      }
    )
  },
  recordDocsPageRead(projectId: string, pageId: string) {
    return request<DocsPageReadRecord>(
      `/api/projects/${encodeURIComponent(projectId)}/docs/pages/${encodeURIComponent(pageId)}/reads`,
      {
        method: 'POST',
      }
    )
  },
}
