'use client'

import type {
  DeliveryApproval,
  DeliveryApprovalResult,
  RecordDeliveryApprovalInput,
} from '@876/projects'
import { request } from './request.js'

const path = '/api/delivery/approvals'
const json = { 'content-type': 'application/json' }

export type ApprovalTarget = { planId: string } | { goalId: string }

export const approvalsClient = {
  record(target: ApprovalTarget, approval: RecordDeliveryApprovalInput) {
    return request<DeliveryApprovalResult>(path, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ target, approval }),
    })
  },
  withdraw(approvalId: string) {
    return request<DeliveryApproval>(path, {
      method: 'DELETE',
      headers: json,
      body: JSON.stringify({ approvalId }),
    })
  },
}
