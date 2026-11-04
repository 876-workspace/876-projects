/**
 * Type-only root. Runtime clients are imported from their authority entrypoint —
 * `@876/workspace/session`, `@876/workspace/service` or `@876/workspace/operator` — so a server-only
 * operator client is never pulled into a browser bundle by a barrel import.
 * Browser-safe organization app-access contracts live at `@876/workspace/app-access`.
 */
export type {
  WorkspaceSessionClient,
  WorkspaceSessionClientOptions,
} from './session.js'
export type {
  WorkspaceOperatorClient,
  WorkspaceOperatorClientOptions,
} from './operator.js'
export type { WorkspaceServiceClient, WorkspaceServiceClientOptions } from './types/service.js'
