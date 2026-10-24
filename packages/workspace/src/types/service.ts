import type {
  CoreOperatorClient,
  CoreOperatorClientOptions,
} from '@876/platform/internal'
import type { Platform876Client } from '@876/core/platform'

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
