import type { ErrorDef } from '../../types/errors.js'
import { HttpStatus } from '../../types/errors.js'

/**
 * API key-related error codes. Keep this registry sorted by code.
 */
export const API_KEY_ERRORS = {
  'api-key/boundary-denied': {
    message: 'The API key cannot act on this organization.',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  'api-key/disabled': {
    message: 'This API key is disabled.',
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  'api-key/immutable-field': {
    message: 'This API key field cannot be changed.',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  'api-key/insufficient-scope': {
    message: 'The API key does not grant the required scope.',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  'api-key/invalid-grant': {
    message: 'The requested API key grant is invalid.',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  'api-key/ip-not-allowed': {
    message: 'This IP address is not allowed to use the API key.',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  'api-key/revoked-terminal': {
    message: 'A revoked API key cannot be changed or rolled.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'api-key/wrong-environment': {
    message: 'This API key belongs to a different environment.',
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  'service-token/no-scope-for-audience': {
    message: 'The API key has no scope for this audience.',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  'service-token/organization-mismatch': {
    message: 'The organization does not match the API key boundary.',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  'service-token/organization-not-entitled': {
    message: 'The organization is not entitled to this app.',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  'service-token/organization-required': {
    message: 'An organization is required for this API key.',
    httpStatus: HttpStatus.BAD_REQUEST,
  },

  'api-key/duplicate': {
    message: 'An API key with this identifier already exists.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'api-key/expired': {
    message: 'This API key has expired. Please generate a new key.',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  'api-key/internal-error': {
    message: 'An unexpected error occurred while processing the API key.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  'api-key/invalid': {
    message: 'The API key provided is invalid.',
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  'api-key/missing': {
    message: 'An API key is required.',
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  'api-key/not-found': {
    message: 'No API key exists with the provided identifier.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'api-key/revoked': {
    message: 'This API key has been revoked. Please generate a new key.',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  'api-key/validation-failed': {
    message: 'Please check the API key input and try again.',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
} as const satisfies Record<string, ErrorDef>
