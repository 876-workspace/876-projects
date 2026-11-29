import type { ClientError } from '@876/projects'

const GENERIC_FAILURE = 'The data could not be loaded.'

export function deliveryLibraryErrorCode(error: unknown): string | undefined {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code
    if (typeof code === 'string' && code) return code
  }
  return undefined
}

export function deliveryLibraryErrorMessage(error: unknown): string {
  let base = GENERIC_FAILURE
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as Pick<ClientError, 'message'>).message
    if (typeof message === 'string' && message) base = message
  }
  if (error && typeof error === 'object' && 'description' in error) {
    const description = (error as { description?: unknown }).description
    if (
      typeof description === 'string' &&
      description.trim() &&
      description.trim() !== base
    ) {
      return `${base}: ${description.trim()}`
    }
  }
  return base
}
