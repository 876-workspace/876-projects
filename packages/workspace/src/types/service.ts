import type { CoreOperatorClient, CoreOperatorClientOptions } from '@876/platform/internal'

export type WorkspaceServiceClientOptions = CoreOperatorClientOptions

export type WorkspaceServiceClient = {
  apps: {
    entitlements: Pick<CoreOperatorClient['organizations']['subscriptions'], 'retrieve'>
  }
  modules: {
    entitlements: { list: CoreOperatorClient['modules']['listEntitled'] }
  }
}
