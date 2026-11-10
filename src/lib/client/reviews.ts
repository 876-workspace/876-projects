import type { ReviewFinding, UpdateFindingInput } from '@876/projects/reviews'
import { request } from './request.js'

export const reviewsClient = {
  retrieveFinding(id: string) {
    return request<ReviewFinding>(
      `/api/reviews/findings/${encodeURIComponent(id)}`
    )
  },
  updateFinding(id: string, input: UpdateFindingInput) {
    return request<ReviewFinding>(
      `/api/reviews/findings/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
    )
  },
}
