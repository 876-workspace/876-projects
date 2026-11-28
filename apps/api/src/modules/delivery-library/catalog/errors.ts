export class CatalogError extends Error {
  readonly status: number
  readonly code: string
  readonly param?: string
  readonly details?: Record<string, unknown>

  constructor(
    status: number,
    code: string,
    message: string,
    extra: { param?: string; details?: Record<string, unknown> } = {}
  ) {
    super(message)
    this.name = 'CatalogError'
    this.status = status
    this.code = code
    if (extra.param) this.param = extra.param
    if (extra.details) this.details = extra.details
  }
}

export const notFound = (what: string, param?: string): CatalogError =>
  new CatalogError(404, `projects/delivery-library-${what}-not-found`, `The ${what.replaceAll('-', ' ')} could not be found.`, { param })

export const invalid = (message: string, param?: string): CatalogError =>
  new CatalogError(400, 'projects/validation-error', message, { param })

export const conflict = (message: string, code = 'projects/delivery-library-conflict'): CatalogError =>
  new CatalogError(409, code, message)

/** Wraps a Customers or Billing service error that carries `code` and an HTTP status. */
export function fromServiceError(error: {
  code: string
  message: string
  httpStatus?: number
  param?: string
  details?: unknown
}): CatalogError {
  return new CatalogError(error.httpStatus ?? 502, error.code, error.message, {
    param: error.param,
    details:
      error.details && typeof error.details === 'object'
        ? (error.details as Record<string, unknown>)
        : undefined,
  })
}
