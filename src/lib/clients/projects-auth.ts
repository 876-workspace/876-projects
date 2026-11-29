import 'server-only'
import { createProjectsAuthResource } from '@876/projects/auth'

const auth = createProjectsAuthResource({
  baseUrl: process.env.PROJECTS_API_URL ?? 'http://localhost:4030',
})

/** Cookie forwarding remains on the web origin; transport belongs to the SDK. */
export function fetchProjectsAuth(
  path: string,
  init: Parameters<typeof auth.request>[1] = {}
) {
  return auth.request(
    path
      .replace(/^\/auth\//, '')
      .split('/')
      .map(decodeURIComponent),
    init
  )
}
