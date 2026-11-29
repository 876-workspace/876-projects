import type { DepartmentErrorCode } from '../../types/departments-errors.js'
import type { ErrorDef } from '../../types/errors.js'
import { HttpStatus } from '../../types/errors.js'

/**
 * Department-related error codes. Keep this registry sorted by code.
 */
export const DEPARTMENT_ERRORS = {
  'department/archived': {
    message: 'Department is archived.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'department/invalid-parent': {
    message: 'Invalid parent department.',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  'department/not-found': {
    message: 'Department not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'department/not-in-organization': {
    message: 'Department does not belong to this organization.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'department/parent-not-in-organization': {
    message: 'Parent department does not belong to this organization.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
} as const satisfies Record<DepartmentErrorCode, ErrorDef>
