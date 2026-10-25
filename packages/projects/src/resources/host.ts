import { z } from 'zod'
import { request } from '../request'
import type { Runtime } from '../runtime'
import type { HostContext } from './host-context'
import { createPlatformOperations } from './host-platform'
import { createWorkspaceOperations } from './host-workspace'
import { createAccountOperations } from './host-account'
import { createBillingOperations } from './host-billing'
import { createStorageOperations } from './host-storage'
import { createTimeOperations } from './host-time'

/** Fixed Projects capabilities used by first-party hosts during standalone extraction. */
export function createHostResources(runtime: Runtime) {
  function withContext(context: HostContext = {}) {
    return {
      platform: createPlatformOperations(runtime, context),
      workspace: createWorkspaceOperations(runtime, context),
      account: createAccountOperations(runtime, context),
      billing: createBillingOperations(runtime, context),
      storage: createStorageOperations(runtime, context),
      time: createTimeOperations(runtime, context),
    }
  }
  return {
    ...withContext(),
    withContext,
    timeConfiguration: () =>
      request(
        runtime,
        { method: 'GET', path: '/v1/host/time/configuration' },
        z.object({ enabled: z.boolean() })
      ),
  }
}
