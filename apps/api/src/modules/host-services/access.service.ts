import type { z } from 'zod'
import type {
  accessStartArgsSchema,
  AccessStart,
} from '@876/projects/host-contracts/access'
import type { ClientApiResult } from '@876/projects/shared/core/client/index'
import { getLogger } from '../../platform/logger.js'
import { providers } from '../../providers/index.js'
import { listModuleStates } from '../module-state/index.js'
import type { HostContext } from './host-context.js'

type Modules = Pick<AccessStart, 'modules' | 'modulesErrorCode'>

/**
 * A failed module read is reported by its code beside the rest of the answer,
 * so the web app still learns who the person is and can create a missing tenant.
 */
async function organizationModules(organizationId: string): Promise<Modules> {
  try {
    const states = await listModuleStates(organizationId)
    return states.error
      ? { modules: null, modulesErrorCode: states.error.code }
      : { modules: states.data, modulesErrorCode: null }
  } catch (error) {
    getLogger('access-start').error(
      { err: error, organizationId },
      'access_start.modules_unavailable'
    )
    return { modules: null, modulesErrorCode: 'projects/internal-error' }
  }
}

/**
 * One answer to "who is this, where do they act and what may they do there".
 * The identity provider answers with the person's own token and makes every
 * choice about them; only the module rows are Projects' own. Nothing is kept
 * between requests.
 */
export async function accessStart(
  [params]: z.output<typeof accessStartArgsSchema>,
  context: HostContext
): Promise<ClientApiResult<AccessStart>> {
  if (!context.accessToken)
    return {
      data: null,
      error: { code: 'auth/no-session', message: 'No active session.' },
    }

  const started = await providers.identity
    .createHostAccountClient(context.accessToken, context.requestId)
    .appAccess.start(
      params.appSlug,
      params.preferredOrganizationId
        ? { organizationId: params.preferredOrganizationId }
        : {}
    )
  if (started.error) return { data: null, error: started.error }

  const { organization_id, features_unavailable, ...answer } = started.data
  return {
    data: {
      ...answer,
      organizationId: organization_id,
      ...(features_unavailable ? { featuresUnavailable: true } : {}),
      ...(organization_id
        ? await organizationModules(organization_id)
        : { modules: null, modulesErrorCode: null }),
    },
    error: null,
  }
}
