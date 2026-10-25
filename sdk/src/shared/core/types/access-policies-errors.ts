import * as z from 'zod'

import type { ApiResult } from './api.js'
import type { Error } from './errors.js'

export const accessPolicyErrorCodeValues = [
  'access-policy/group-archived',
  'access-policy/invalid-rule',
  'access-policy/not-found',
] as const

export const accessPolicyErrorCodeSchema = z.enum(accessPolicyErrorCodeValues)

/** Stable app-owned error code for access-policy operations. */
export type AccessPolicyErrorCode = z.infer<typeof accessPolicyErrorCodeSchema>

export const accessPolicyServiceErrorSchema = z.strictObject({
  code: accessPolicyErrorCodeSchema,
  message: z.string().trim().min(1),
  httpStatus: z.custom<Error<AccessPolicyErrorCode>['httpStatus']>(
    (value) => typeof value === 'number' && value >= 100 && value <= 599
  ),
  description: z.string().trim().min(1).optional(),
  param: z.string().trim().min(1).optional(),
}) satisfies z.ZodType<Error<AccessPolicyErrorCode>>

export type AccessPolicyServiceResult<TSuccess> = ApiResult<
  TSuccess,
  Error<AccessPolicyErrorCode>
>
