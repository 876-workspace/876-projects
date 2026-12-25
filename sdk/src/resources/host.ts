import { z } from 'zod'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { HostContext } from './host-context.js'
import { createPlatformOperations } from './host-platform.js'
import { createAccessOperations } from './host-access.js'
import { createWorkspaceOperations } from './host-workspace.js'
import { createAccountOperations } from './host-account.js'
import { createBillingOperations } from './host-billing.js'
import { createStorageOperations } from './host-storage.js'
import { createTimeOperations } from './host-time.js'

/** Fixed Projects capabilities used by first-party hosts during standalone extraction. */
export function createHostResources(runtime: Runtime) {
  function withContext(context: HostContext = {}) {
    return {
      platform: createPlatformOperations(runtime, context),
      access: createAccessOperations(runtime, context),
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
