'use client'

import type { DeliveryModuleState } from '@876/projects/contracts'

import { request } from './request'

/** Delivery writes go through this app's routes, scoped by the sealed session. */
export const deliveryClient = {
  setEnabled(isEnabled: boolean) {
    return request<DeliveryModuleState>('/api/delivery/module-state', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ isEnabled }),
    })
  },
}
