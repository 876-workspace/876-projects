// @876/core — shared foundation for the 876 monorepo.
//
// Holds the cross-cutting primitives consumed by the domain SDK packages
// (@876/account, @876/admin) and the apps: the error registry and
// getError, id generation, timestamp helpers, and base API/error contracts.
// Subpath exports (e.g. './lib/errors/index.js') are also
// available; this barrel is a convenience aggregate.
export * from './lib/errors/index.js'
export * from './lib/id/index.js'
export * from './lib/timestamps.js'

export * from './types/errors.js'
export * from './types/api.js'
export * from './types/id.js'
export * from './api.js'

export * from './types/accounts-errors.js'
export * from './types/addresses-errors.js'
export * from './types/api-keys-errors.js'
export * from './types/app-assignments-errors.js'
export * from './types/apps-errors.js'
export * from './types/auth-errors.js'
export * from './types/contacts-errors.js'
export * from './types/departments-errors.js'
export * from './types/employees-errors.js'
export * from './types/features-errors.js'
export * from './types/invites-errors.js'
export * from './types/locations-errors.js'
export * from './types/memberships-errors.js'
export * from './types/oauth-grants-errors.js'
export * from './types/organizations-errors.js'
export * from './types/products-errors.js'
export * from './types/profiles-errors.js'
export * from './types/provisioning.js'
export * from './types/provider-errors.js'
export * from './types/reserved-usernames-errors.js'
export * from './types/roles-errors.js'
export * from './types/sessions-errors.js'
export * from './types/subscriptions-errors.js'
export * from './types/user-errors.js'
export * from './types/user-features-errors.js'

// Shared client runtime and bridge transport.
export {
  buildClientQuery,
  DEFAULT_DEVELOPMENT_API_BASE_URL,
  DEFAULT_PRODUCTION_API_BASE_URL,
  isProductionEnv,
  readClientEnv,
  resolve876ApiBaseUrl,
  resolveClientBaseUrl,
  resolveClientUrl,
  requestApiResult,
  readApiResult,
  sendClientRequest,
  CLIENT_INVALID_RESPONSE_ERROR,
  NETWORK_OFFLINE_ERROR,
} from './client/index.js'
export type {
  ClientApiResult,
  ClientAppError,
  ClientHttpMethod,
  ClientHttpResult,
  ClientRequestInit,
  ClientRetryOptions,
  ClientTransport,
  ResourceFactory,
} from './client/index.js'
export {
  apiBridgeUrl,
  appendSetCookies,
  copyBridgeResponse,
  DEFAULT_SERVER_API_BASE_URL,
  fetchApiBridge,
  getSetCookies,
} from './fetch/bridge.js'
export type {
  ApiBridgeRequestInit,
  ApiBridgeRetryOptions,
} from './fetch/bridge.js'
