import { HttpStatus, type ErrorDef } from '../../types/errors.js'

/** Canonical errors for the shared HR workforce service. */
export const HR_ERRORS = {
  'hr/worker-not-found': {
    message: 'HR worker not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'hr/employment-not-found': {
    message: 'HR employment not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'hr/primary-employment-exists': {
    message: 'The worker already has a primary active employment.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'hr/employment-ended': {
    message: 'The employment has already ended.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'hr/invalid-manager': {
    message: 'The manager assignment is invalid.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'hr/duplicate-employee-number': {
    message: 'The employee number is already in use.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'hr/forbidden': {
    message: 'You do not have permission to perform this HR action.',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  'hr/internal': {
    message: 'Internal server error.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  'hr/invalid-response': {
    message: 'HR API returned an invalid response.',
    httpStatus: HttpStatus.BAD_GATEWAY,
  },
  'hr/not-configured': {
    message: 'HR client is not configured.',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
  'hr/not-found': {
    message: 'Not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'hr/unauthorized': {
    message: 'Unauthorized.',
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  'hr/validation': {
    message: 'Invalid HR request.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'hr/invalid-hire': {
    message: 'Invalid hire request: only consented directory-safe fields are accepted.',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  'hr/identity-failed': {
    message: 'The Core identity operation failed.',
    httpStatus: HttpStatus.BAD_GATEWAY,
  },
} as const satisfies Record<string, ErrorDef>

export type HrErrorCode = keyof typeof HR_ERRORS
