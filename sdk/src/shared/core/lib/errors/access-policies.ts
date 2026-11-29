import type { AccessPolicyErrorCode } from '../../types/access-policies-errors.js'
import type { ErrorDef } from '../../types/errors.js'
import { HttpStatus } from '../../types/errors.js'

/**
 * Access-policy error codes. Keep this registry sorted by code.
 * Policies only manage group membership; groups remain the only thing that
 * grants app access. A policy never touches roles or app assignments.
 */
export const ACCESS_POLICY_ERRORS = {
  'access-policy/group-archived': {
    message: 'The policy target group is archived and confers no access.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'access-policy/invalid-rule': {
    message: 'The access policy rule is invalid.',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  'access-policy/not-found': {
    message: 'Access policy not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
} as const satisfies Record<AccessPolicyErrorCode, ErrorDef>
