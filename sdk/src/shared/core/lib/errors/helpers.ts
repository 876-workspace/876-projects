import type { AppError, Error, ErrorDef } from '../../types/errors.js'

import { ACCOUNT_ERRORS } from './accounts.js'
import { ADDRESS_ERRORS } from './addresses.js'
import { API_KEY_ERRORS } from './api-keys.js'
import { APP_ACCESS_ERRORS } from './app-access.js'
import { APP_ASSIGNMENT_ERRORS } from './app-assignments.js'
import { APP_ERRORS } from './apps.js'
import { ACCESS_POLICY_ERRORS } from './access-policies.js'
import { AUTH_ERRORS } from './auth.js'
import { BILLING_ERRORS } from './billing.js'
import { CONTACT_ERRORS } from './contacts.js'
import { COURIERS_ERRORS } from './couriers.js'
import { CRM_ERRORS } from './crm.js'
import { DEPARTMENT_ERRORS } from './departments.js'
import { EMPLOYEE_ERRORS } from './employees.js'
import { FEATURE_ERRORS } from './features.js'
import { GENERIC_ERRORS } from './generic.js'
import { GROUP_ERRORS } from './groups.js'
import { HR_ERRORS } from './hr.js'
import { INVITE_ERRORS } from './invites.js'
import { INTEGRATION_KEY_ERRORS } from './integration-keys.js'
import { LOCATION_ERRORS } from './locations.js'
import { MEMBERSHIP_ERRORS } from './memberships.js'
import { OAUTH_GRANT_ERRORS } from './oauth-grants.js'
import { ORGANIZATION_ERRORS } from './organizations.js'
import { POSITION_ERRORS } from './positions.js'
import { PRODUCT_ERRORS } from './products.js'
import { PROFILE_ERRORS } from './profiles.js'
import { PROVIDER_ERRORS } from './provider.js'
import { REQUEST_ERRORS } from './request.js'
import { RESERVED_USERNAME_ERRORS } from './reserved-usernames.js'
import { ROLE_ERRORS } from './roles.js'
import { SERVICE_AUTH_ERRORS } from './service-auth.js'
import { SESSION_ERRORS } from './sessions.js'
import { STORAGE_ERRORS } from './storage.js'
import { SUBSCRIPTION_ERRORS } from './subscriptions.js'
import { TENANT_ERRORS } from './tenants.js'
import { TIME_ERRORS } from './time.js'
import { USER_FEATURE_ERRORS } from './user-features.js'
import { USER_ERRORS } from './users.js'
import { WORK_ERRORS } from './work.js'

export const ERRORS = {
  ...ACCESS_POLICY_ERRORS,
  ...ACCOUNT_ERRORS,
  ...ADDRESS_ERRORS,
  ...API_KEY_ERRORS,
  ...APP_ACCESS_ERRORS,
  ...APP_ASSIGNMENT_ERRORS,
  ...APP_ERRORS,
  ...AUTH_ERRORS,
  ...BILLING_ERRORS,
  ...CONTACT_ERRORS,
  ...COURIERS_ERRORS,
  ...CRM_ERRORS,
  ...DEPARTMENT_ERRORS,
  ...EMPLOYEE_ERRORS,
  ...FEATURE_ERRORS,
  ...GENERIC_ERRORS,
  ...GROUP_ERRORS,
  ...HR_ERRORS,
  ...INVITE_ERRORS,
  ...INTEGRATION_KEY_ERRORS,
  ...LOCATION_ERRORS,
  ...MEMBERSHIP_ERRORS,
  ...OAUTH_GRANT_ERRORS,
  ...ORGANIZATION_ERRORS,
  ...POSITION_ERRORS,
  ...PRODUCT_ERRORS,
  ...PROFILE_ERRORS,
  ...PROVIDER_ERRORS,
  ...REQUEST_ERRORS,
  ...RESERVED_USERNAME_ERRORS,
  ...ROLE_ERRORS,
  ...SERVICE_AUTH_ERRORS,
  ...SESSION_ERRORS,
  ...STORAGE_ERRORS,
  ...SUBSCRIPTION_ERRORS,
  ...TENANT_ERRORS,
  ...TIME_ERRORS,
  ...USER_ERRORS,
  ...USER_FEATURE_ERRORS,
  ...WORK_ERRORS,
} as const satisfies Record<string, ErrorDef>

type ErrorCode = keyof typeof ERRORS

type ErrorOptions = {
  param?: string
}

/** Creates an application error object for the given error code. */
export function getError<Code extends ErrorCode>(
  code: Code,
  options?: ErrorOptions
): Error<Code>
export function getError(code: string, options?: ErrorOptions): Error<ErrorCode>
export function getError(
  code: string,
  options?: ErrorOptions
): Error<ErrorCode> {
  const errorCode = isErrorCode(code) ? code : getFallbackErrorCode(code)
  const definition = ERRORS[errorCode]
  const error: Error<ErrorCode> = {
    code: errorCode,
    message: definition.message,
    httpStatus: definition.httpStatus,
  }

  if ('description' in definition && typeof definition.description === 'string')
    error.description = definition.description
  if (options?.param) error.param = options.param

  return error
}

/** Checks whether the given string is a registered error code. */
export function isErrorCode(code: string): code is ErrorCode {
  return Object.hasOwn(ERRORS, code)
}

/** Converts a server-side error into a client-safe app error. */
export function toAppError<Code extends string>(
  error: Error<Code>
): AppError<Code> {
  return {
    code: error.code,
    message: error.message,
  }
}

/** Type guard that checks whether a service result is an app error. */
export function isError<Code extends string>(
  result: unknown
): result is Error<Code> {
  return (
    typeof result === 'object' &&
    result !== null &&
    'code' in result &&
    typeof (result as Record<string, unknown>).code === 'string' &&
    'message' in result &&
    typeof (result as Record<string, unknown>).message === 'string' &&
    'httpStatus' in result &&
    typeof (result as Record<string, unknown>).httpStatus === 'number'
  )
}

function getFallbackErrorCode(code: string): ErrorCode {
  if (
    code.startsWith('app-access/') ||
    code.startsWith('app-membership/') ||
    code.startsWith('app-permission/') ||
    code.startsWith('app-role/')
  )
    return 'app-access/internal-error'
  if (code.startsWith('account/')) return 'account/internal-error'
  if (code.startsWith('user/')) return 'user/internal-error'
  if (code.startsWith('api-key/')) return 'api-key/internal-error'
  if (code.startsWith('membership/')) return 'membership/internal-error'
  if (code.startsWith('organization/')) return 'organization/internal-error'
  if (code.startsWith('provider/')) return 'provider/internal-error'
  if (code.startsWith('feature/')) return 'feature/internal-error'
  if (code.startsWith('hr/')) return 'hr/internal'
  if (code.startsWith('time/')) return 'time/internal'
  if (code.startsWith('crm/')) return 'crm/internal'
  if (code.startsWith('work/')) return 'work/internal'
  if (code.startsWith('request/')) return 'request/invalid'
  if (code.startsWith('error/')) return 'error/unknown'
  if (code.startsWith('integration-key/')) return 'integration-key/invalid'
  if (code.startsWith('auth/')) return 'auth/unknown-error'

  return 'auth/unknown-error'
}
