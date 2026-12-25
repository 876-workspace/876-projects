'use client'

import type {
  IdentifyOutsidePullRequestInput,
  OutsidePullRequest,
  WorkHandoff,
} from '@876/projects/contracts'
import { request } from './request.js'

const one = (handoffId: string) =>
  `/api/work-handoffs/${encodeURIComponent(handoffId)}`

export const workHandoffsClient = {
  identifyOutside(input: IdentifyOutsidePullRequestInput) {
    return request<OutsidePullRequest>('/api/work-handoffs/outside/identify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  revokeKey(handoffId: string) {
    return request<WorkHandoff>(`${one(handoffId)}/key/revoke`, {
      method: 'POST',
    })
  },
  close(handoffId: string) {
    return request<WorkHandoff>(`${one(handoffId)}/close`, { method: 'POST' })
  },
}
