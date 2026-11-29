import { Router } from 'express'
import { assertExtensionModuleKey } from '@876/projects/extensions'
import { requireInternalKey } from '../http/internal-auth.js'
import { requireModules } from '../http/module-access.js'
import { authorizeProjectsScope } from '../http/scoped-auth.js'
import { createPortalHost } from './portal-host.js'
import { apiExtensions } from './manifest.js'
import type { ApiExtensions, ExtensionRouterHelpers } from './types.js'

const defaultHelpers: ExtensionRouterHelpers = {
  requireInternalKey,
  authorizeProjectsScope,
  requireModules,
  createRouter: () => Router({ mergeParams: true }),
  portalHost: createPortalHost(),
}

function uniqueModules(
  slot: string,
  entries: ApiExtensions['apiRouters']
): void {
  const seen = new Set<string>()
  for (const entry of entries) {
    assertExtensionModuleKey(entry.module, slot)
    if (seen.has(entry.module))
      throw new Error(
        `Extension ${slot} module "${entry.module}" is duplicated.`
      )
    seen.add(entry.module)
  }
}

/**
 * Mounts extension routers. With the Community manifest nothing is mounted,
 * so no extra route is reachable.
 */
export function mountApiExtensions(
  router: Router,
  extensions: ApiExtensions = {
    ...apiExtensions,
    apiRouters: apiExtensions.apiRouters.filter(
      ({ module }) => module !== 'customers' && module !== 'delivery-library'
    ),
    publicRouters: apiExtensions.publicRouters.filter(
      ({ module }) => module !== 'customers'
    ),
  },
  helpers: ExtensionRouterHelpers = defaultHelpers
): void {
  uniqueModules('apiRouters', extensions.apiRouters)
  uniqueModules('publicRouters', extensions.publicRouters)
  for (const entry of extensions.apiRouters)
    router.use(
      `/v1/organizations/:organizationId/x/${entry.module}`,
      helpers.requireInternalKey,
      entry.create(helpers)
    )
  for (const entry of extensions.publicRouters)
    router.use(
      `/portal/organizations/:organizationId/x/${entry.module}`,
      entry.create(helpers)
    )
  mountExtensionJobs(router, extensions, helpers)
}

/** Runs one extension job on demand; the scheduler calls this internal route. */
function mountExtensionJobs(
  router: Router,
  extensions: ApiExtensions,
  helpers: ExtensionRouterHelpers
): void {
  const ids = new Set<string>()
  for (const job of extensions.jobs) {
    assertExtensionModuleKey(job.id, 'jobs')
    if (ids.has(job.id))
      throw new Error(`Extension job "${job.id}" is duplicated.`)
    ids.add(job.id)
  }
  if (!extensions.jobs.length) return
  router.post(
    '/internal/extension-jobs/:jobId',
    helpers.requireInternalKey,
    async (req, res, next) => {
      const job = extensions.jobs.find((entry) => entry.id === req.params.jobId)
      if (!job) {
        res.status(404).json({
          data: null,
          error: {
            code: 'projects/not-found',
            message: 'No such extension job.',
          },
        })
        return
      }
      try {
        await job.run({ now: new Date() })
        res.json({ data: { id: job.id, status: 'completed' }, error: null })
      } catch (error) {
        next(error)
      }
    }
  )
}
