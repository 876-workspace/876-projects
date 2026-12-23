'use client'

import type { WorkHandoff } from '@876/projects/contracts'
import { request } from './request.js'

const one = (handoffId: string) =>
  `/api/work-handoffs/${encodeURIComponent(handoffId)}`

export const workHandoffsClient = {
  revokeKey(handoffId: string) {
    return request<WorkHandoff>(`${one(handoffId)}/key/revoke`, {
      method: 'POST',
    })
  },
  close(handoffId: string) {
    return request<WorkHandoff>(`${one(handoffId)}/close`, { method: 'POST' })
  },
}
