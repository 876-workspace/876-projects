import type { GroupErrorCode } from '../../types/groups-errors.js'
import type { ErrorDef } from '../../types/errors.js'
import { HttpStatus } from '../../types/errors.js'

/**
 * Group-related error codes. Keep this registry sorted by code.
 * Groups are IAM objects; departments and positions never become groups.
 */
export const GROUP_ERRORS = {
  'group/app-not-entitled': {
    message: 'This organization is not entitled to use the app.',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  'group/duplicate-name': {
    message: 'A group with this name already exists in the organization.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'group/member-not-in-organization': {
    message: 'The member does not belong to this organization.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'group/not-found': {
    message: 'Group not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'group/role-not-in-app': {
    message: 'The role does not belong to this app in this organization.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
} as const satisfies Record<GroupErrorCode, ErrorDef>
