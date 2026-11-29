'use client'

import type {
  DocsProjectConfig,
  DocsProjectConfigInput,
} from '@876/projects/contracts'
import { request } from './request.js'

export const docsClient = {
  updateProjectConfig(projectId: string, input: DocsProjectConfigInput) {
    return request<DocsProjectConfig>(
      `/api/projects/${encodeURIComponent(projectId)}/docs/project-config`,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }
    )
  },
}
