import type { PositionErrorCode } from '../../types/positions-errors.js'
import type { ErrorDef } from '../../types/errors.js'
import { HttpStatus } from '../../types/errors.js'

/**
 * Position-related error codes. Keep this registry sorted by code.
 */
export const POSITION_ERRORS = {
  'position/archived': {
    message: 'Position is archived.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'position/duplicate-code': {
    message: 'A position with this code already exists.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'position/not-found': {
    message: 'Position not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
} as const satisfies Record<PositionErrorCode, ErrorDef>
