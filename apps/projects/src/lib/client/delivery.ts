'use client'

import type {
  AgentExecutionReport,
  DeliveryModuleState,
} from '@876/projects/contracts'

import type { ActiveDeliveryWorkList } from '@876/projects'
import { request } from './request'

export const deliveryClient = {
  report(reportId: string, signal?: AbortSignal) {
    return request<AgentExecutionReport>(
      `/api/delivery/reports/${encodeURIComponent(reportId)}`,
      { signal }
    )
  },
  setEnabled(isEnabled: boolean) {
    return request<DeliveryModuleState>('/api/delivery/module-state', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ isEnabled }),
    })
  },
  active(limit: number, signal?: AbortSignal) {
    return request<ActiveDeliveryWorkList>(
      `/api/delivery/active?limit=${limit}`,
      {
        signal,
      }
    )
  },
}
