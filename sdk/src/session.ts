import { createFleetResource } from './resources/machines.js'
import { createCommentsResource } from './resources/comments.js'
import { createIssuesResource } from './resources/issues.js'
import { createMyWorkResource } from './resources/my-work.js'
import { createNotificationsResource } from './resources/notifications.js'
import { createProjectsResource } from './resources/projects.js'
import { createTeamsResource } from './resources/teams.js'
import { createDocsResource } from './resources/docs.js'
import { buildRuntime } from './runtime.js'

export interface SessionClientOptions {
  baseUrl: string
  accessToken?: string
  fetch?: typeof fetch
  requestId?: string
}

/**
 * Signed-in user access to Projects for native clients such as the Projects
 * mobile app. The caller passes the user's Core-issued OAuth access token;
 * the Projects API verifies the bearer, binds it to the path organization,
 * and enforces the caller's app permissions on every route.
 *
 * The service is the authorization boundary: routes outside the session-opened
 * subset keep requiring the internal credential and answer 401 to a bearer.
 * The session-opened subset is project reads, issue reads plus gated
 * create/edit, comment reads plus gated create/edit/delete, notification
 * reads, self-scoped My Work reads, and organization-flag-gated Team operations
 * with resource checks and canonical Core Membership resolution. Docs page
 * reads and approval also use this verified person authority; pending content
 * requires an explicit opt-in and Docs maintainer permission.
 *
 * This entrypoint stays free of `server-only` so native runtimes can import
 * it. It never accepts an internal key — a bearer and an internal key are
 * mutually exclusive authorities.
 */
export function createProjectsSessionClient(options: SessionClientOptions) {
  const runtime = buildRuntime(options)
  const docs = createDocsResource(runtime)
  const fleet = createFleetResource(runtime, (organizationId) =>
    `/v1/organizations/${encodeURIComponent(organizationId)}/delivery`,
  )
  return {
    releaseQueues: {
      list: fleet.releaseQueues,
      claim: fleet.claimRelease,
      renew: fleet.renewRelease,
      release: fleet.releaseClaim,
      enqueue: fleet.enqueueReleaseMerges,
      finish: fleet.finishRelease,
    },
    docs: { approve: docs.approve, page: docs.page, pageByKey: docs.pageByKey },
    teams: createTeamsResource(runtime),
    projects: createProjectsResource(runtime),
    issues: createIssuesResource(runtime),
    comments: createCommentsResource(runtime),
    notifications: createNotificationsResource(runtime),
    myWork: createMyWorkResource(runtime),
  }
}

export type ProjectsSessionClient = ReturnType<
  typeof createProjectsSessionClient
>
