/**
 * Fixture API manifest. Substituted for `apps/api/src/extensions/manifest`
 * through `PROJECTS_API_EXTENSIONS_ENTRY`, it fills every API slot.
 */
import type {
  ApiExtensions,
  ExtensionRouterHelpers,
} from '../../../apps/api/src/extensions/types'
import { FIXTURE_MARKER, FIXTURE_MODULE } from './marker'

const hello = ({ createRouter }: ExtensionRouterHelpers) => {
  const router = createRouter()
  router.get('/ping', (req, res) =>
    res.json({
      data: {
        marker: FIXTURE_MARKER,
        organizationId: req.params.organizationId,
      },
      error: null,
    })
  )
  return router
}

export const apiExtensions: ApiExtensions = {
  apiRouters: [{ module: FIXTURE_MODULE, create: hello }],
  publicRouters: [{ module: FIXTURE_MODULE, create: hello }],
  guidanceSources: [
    {
      id: 'fixture-source',
      entries: async () => [],
    },
  ],
  jobs: [
    {
      id: 'fixture-job',
      run: async () => {
        console.log(FIXTURE_MARKER)
      },
    },
  ],
}
