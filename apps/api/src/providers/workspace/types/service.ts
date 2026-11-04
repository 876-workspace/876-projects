import type {
  CoreOperatorClient,
  CoreOperatorClientOptions,
} from '../lib/platform/internal.js'
import type { Platform876Client } from '../../core/platform/index.js'

export type WorkspaceServiceClientOptions = CoreOperatorClientOptions

export type WorkspaceServiceClient = {
  apps: {
    entitlements: Pick<
      CoreOperatorClient['organizations']['subscriptions'],
      'retrieve'
    >
    resourceEntitlements: Platform876Client['appResourceEntitlements']
  }
  modules: {
    entitlements: { list: CoreOperatorClient['modules']['listEntitled'] }
  }
}
