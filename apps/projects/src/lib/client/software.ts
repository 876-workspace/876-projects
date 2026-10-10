'use client'

import type {
  SoftwareEntity,
  SoftwareReviewInput,
  SoftwareBindingReviewInput,
} from '@876/projects/contracts'
import { request } from './request'

export const softwareClient = {
  review(projectId: string, entityRef: string, input: SoftwareReviewInput) {
    return request<SoftwareEntity>(
      `/api/projects/${encodeURIComponent(projectId)}/software/${encodeURIComponent(entityRef)}/review`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
    )
  },
  reviewBinding(
    projectId: string,
    entityRef: string,
    linkId: string,
    input: Omit<SoftwareBindingReviewInput, 'userId'>
  ) {
    return request<{ id: string; freshness: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/software/${encodeURIComponent(entityRef)}/bindings/${encodeURIComponent(linkId)}/review`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
    )
  },
}
