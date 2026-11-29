import * as z from 'zod'

import type { ApiResult } from './api.js'
import type { Error } from './errors.js'

export const groupErrorCodeValues = [
  'group/app-not-entitled',
  'group/duplicate-name',
  'group/member-not-in-organization',
  'group/not-found',
  'group/role-not-in-app',
] as const

export const groupErrorCodeSchema = z.enum(groupErrorCodeValues)

/** Stable app-owned error code for group operations. */
export type GroupErrorCode = z.infer<typeof groupErrorCodeSchema>

export const groupServiceErrorSchema = z.strictObject({
  code: groupErrorCodeSchema,
  message: z.string().trim().min(1),
  httpStatus: z.custom<Error<GroupErrorCode>['httpStatus']>(
    (value) => typeof value === 'number' && value >= 100 && value <= 599
  ),
  description: z.string().trim().min(1).optional(),
  param: z.string().trim().min(1).optional(),
}) satisfies z.ZodType<Error<GroupErrorCode>>

export type GroupServiceResult<TSuccess> = ApiResult<
  TSuccess,
  Error<GroupErrorCode>
>
