'use client'

import type {
  CreateGoalCustomFieldInput,
  GoalCustomField,
  UpdateGoalCustomFieldInput,
} from '@876/projects/contracts'

import { request } from './request.js'

export const goalCustomFieldsClient = {
  create(params: CreateGoalCustomFieldInput) {
    return request<GoalCustomField>('/api/goal-custom-fields', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },
  update(id: string, params: UpdateGoalCustomFieldInput) {
    return request<GoalCustomField>(
      `/api/goal-custom-fields/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
      }
    )
  },
  delete(id: string) {
    return request<{ object: string; id: string; deleted: true }>(
      `/api/goal-custom-fields/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    )
  },
}
