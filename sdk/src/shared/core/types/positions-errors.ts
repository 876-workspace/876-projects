import * as z from 'zod'

import type { ApiResult } from './api.js'
import type { Error } from './errors.js'

export const positionErrorCodeValues = [
  'position/archived',
  'position/duplicate-code',
  'position/not-found',
] as const

export const positionErrorCodeSchema = z.enum(positionErrorCodeValues)

/**
 * Stable app-owned error code for position operations.
 */
export type PositionErrorCode = z.infer<typeof positionErrorCodeSchema>

export const positionServiceErrorSchema = z.strictObject({
  code: positionErrorCodeSchema,
  message: z.string().trim().min(1),
  httpStatus: z.custom<Error<PositionErrorCode>['httpStatus']>(
    (value) => typeof value === 'number' && value >= 100 && value <= 599
  ),
  description: z.string().trim().min(1).optional(),
  param: z.string().trim().min(1).optional(),
}) satisfies z.ZodType<Error<PositionErrorCode>>

export type PositionServiceResult<TSuccess> = ApiResult<
  TSuccess,
  Error<PositionErrorCode>
>
