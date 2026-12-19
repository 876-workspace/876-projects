export const API_ERRORS = {
  'acme/issue-not-found': {
    message: 'The issue could not be found.',
    httpStatus: 404,
  },
  'acme/issue-closed': {
    message: 'The issue is already closed.',
    httpStatus: 409,
  },
  'acme/rate-limited': {
    message: 'Too many requests.',
    httpStatus: 429,
    retryable: true,
  },
  'acme/old-code': {
    message: 'Replaced.',
    httpStatus: 400,
    renamedTo: 'acme/issue-closed',
  },
} as const

export type ApiErrorCode = keyof typeof API_ERRORS

export function getError(code: ApiErrorCode | string) {
  return { code }
}
