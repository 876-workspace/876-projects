import { HttpStatus, type ErrorDef } from '../../types/errors.js'

export const SERVICE_AUTH_ERRORS = {
  'service-auth/credential-rejected': {
    message: 'The service credential was rejected.',
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  'service-auth/invalid-response': {
    message: 'The service token response was invalid.',
    httpStatus: HttpStatus.BAD_GATEWAY,
  },
  'service-auth/not-configured': {
    message: 'Service authentication is not configured.',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
  'service-auth/unavailable': {
    message: 'Service authentication is temporarily unavailable.',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
} as const satisfies Record<string, ErrorDef>
