import type { EmployeeErrorCode } from '../../types/employees-errors.js'
import type { ErrorDef } from '../../types/errors.js'
import { HttpStatus } from '../../types/errors.js'

/**
 * Employee-related error codes. Keep this registry sorted by code.
 */
export const EMPLOYEE_ERRORS = {
  'employee/duplicate-membership': {
    message: 'This membership already has an employee profile.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'employee/duplicate-number': {
    message: 'This employee number is already used in this organization.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'employee/managed-by-hr': {
    message: 'This work profile is managed by 876 HR.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'employee/not-found': {
    message: 'Employee profile not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
} as const satisfies Record<EmployeeErrorCode, ErrorDef>
