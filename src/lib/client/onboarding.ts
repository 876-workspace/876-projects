'use client'

import { request } from './request.js'

import type { OnboardingCompletion } from '@/types/access'

export const onboarding = {
  createOrganization(params: { name?: string } | { name: string; action: 'create-new'; requestId: string } = {}) {
    return request<OnboardingCompletion>('/api/onboarding/organization', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },
}
