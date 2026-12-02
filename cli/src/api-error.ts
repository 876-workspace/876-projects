/** An error body from the Projects API, as the SDK returns it. */
export type ApiErrorBody = {
  code: string
  message: string
  param?: string | undefined
  description?: string | undefined
}

/**
 * One line that names what the API refused: its code, message, the field it
 * rejected and its explanation. A bare message such as "The request could not
 * be processed." hides which request part was wrong.
 */
export function describeApiError(error: ApiErrorBody): string {
  const detail = [
    error.param ? `field ${error.param}` : '',
    error.description ?? '',
  ]
    .filter(Boolean)
    .join(': ')
  return `Error [${error.code}]: ${error.message}${detail ? ` (${detail})` : ''}`
}
