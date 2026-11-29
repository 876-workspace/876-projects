import { HttpStatus, type ErrorDef } from '../../types/errors.js'

/** Canonical errors for the shared Time service. */
export const TIME_ERRORS = {
  'time/entry-locked': {
    message: 'This time entry is locked by its timesheet.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'time/entry-not-found': {
    message: 'Time entry not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'time/forbidden': {
    message: 'You do not have permission to perform this Time action.',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  'time/internal': {
    message: 'Internal server error.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  'time/invalid-duration': {
    message: 'The time entry duration is invalid.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'time/invalid-response': {
    message: 'Time API returned an invalid response.',
    httpStatus: HttpStatus.BAD_GATEWAY,
  },
  'time/invalid-transition': {
    message: 'The timesheet status transition is invalid.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'time/not-configured': {
    message: 'Time client is not configured.',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
  'time/not-found': {
    message: 'Not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'time/self-approval-forbidden': {
    message: 'Workers cannot approve their own timesheets.',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  'time/timer-already-running': {
    message: 'A timer is already running for this worker.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'time/timer-not-found': {
    message: 'No running timer was found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'time/timesheet-not-found': {
    message: 'Timesheet not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'time/unauthorized': {
    message: 'Unauthorized.',
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  'time/validation': {
    message: 'Invalid Time request.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
} as const satisfies Record<string, ErrorDef>

export type TimeErrorCode = keyof typeof TIME_ERRORS
