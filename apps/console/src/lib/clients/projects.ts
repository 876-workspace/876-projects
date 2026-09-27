import 'server-only'

import { getServiceCredential } from './credential'

import { create876ProjectsOperatorClient } from '@876/projects/operator'

function options(requestId?: string) {
  return {
    credential: getServiceCredential(),
    baseUrl: process.env.PROJECTS_API_URL,
    requestId,
  }
}

export function createProjects(requestId?: string) {
  return create876ProjectsOperatorClient(options(requestId))
}

export const projects = createProjects()
