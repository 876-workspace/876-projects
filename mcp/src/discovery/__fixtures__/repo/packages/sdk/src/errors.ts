export class AcmeTimeoutError extends Error {
  readonly code = 'acme/sdk-timeout'
  readonly status = 408

  constructor() {
    super('The request took too long.')
  }
}

export class AcmeErrorWithStack extends Error {
  readonly code = 'acme/sdk-internal'
  readonly statusCode = 500
  readonly stack = 'Error: at internal.ts:1'
}
