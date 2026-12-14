'use client'

import type { PreferenceProfileKey } from '@876/projects/preferences'
import { request } from './request.js'

import type { OnboardingCompletion } from '@/types/access'

export const onboarding = {
  createOrganization(params: { name?: string; preferenceProfile?: PreferenceProfileKey } | { name: string; action: 'create-new'; requestId: string; preferenceProfile?: PreferenceProfileKey } = {}) {
    return request<OnboardingCompletion>('/api/onboarding/organization', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    })
  },
}
