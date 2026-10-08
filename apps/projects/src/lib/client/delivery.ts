'use client'

import type { DeliveryModuleState } from '@876/projects/contracts'

import type { ActiveDeliveryWorkList } from '@876/projects'
import { request } from './request'

export const deliveryClient = {
  setEnabled(isEnabled: boolean) {
    return request<DeliveryModuleState>('/api/delivery/module-state', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ isEnabled }),
    })
  },
  active(limit: number, signal?: AbortSignal, liveOnly = false) {
    return request<ActiveDeliveryWorkList>(
      `/api/delivery/active?limit=${limit}${liveOnly ? '&liveOnly=true' : ''}`,
      {
        signal,
      }
    )
  },
}
