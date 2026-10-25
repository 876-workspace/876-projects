import 'server-only'

import { create876CoreOperatorClient } from './lib/platform/internal'
import { create876PlatformClient } from '@876/core/platform'
import type {
  WorkspaceServiceClient,
  WorkspaceServiceClientOptions,
} from './types/service'

/** Read-only Core capabilities for a scoped first-party service credential. */
export function create876WorkspaceServiceClient(
  options: WorkspaceServiceClientOptions
): WorkspaceServiceClient {
  const core = create876CoreOperatorClient(options)
  const platform = create876PlatformClient(options)
  return {
    apps: {
      entitlements: { retrieve: core.organizations.subscriptions.retrieve },
      resourceEntitlements: platform.appResourceEntitlements,
    },
    modules: { entitlements: { list: core.modules.listEntitled } },
  }
}

export type {
  WorkspaceServiceClient,
  WorkspaceServiceClientOptions,
} from './types/service'
