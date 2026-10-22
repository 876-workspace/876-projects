import 'server-only'

import { create876CoreOperatorClient } from '@876/platform/internal'
import type { WorkspaceServiceClient, WorkspaceServiceClientOptions } from './types/service'

/** Read-only Core capabilities for a scoped first-party service credential. */
export function create876WorkspaceServiceClient(
  options: WorkspaceServiceClientOptions
): WorkspaceServiceClient {
  const core = create876CoreOperatorClient(options)
  return {
    apps: { entitlements: { retrieve: core.organizations.subscriptions.retrieve } },
    modules: { entitlements: { list: core.modules.listEntitled } },
  }
}

export type { WorkspaceServiceClient, WorkspaceServiceClientOptions } from './types/service'
