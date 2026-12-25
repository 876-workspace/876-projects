/**
 * How the web app words a failed request. The SDK's outage error carries CLI
 * guidance (a server URL, a status and an `eight76 login` command) that is
 * right in a terminal and wrong in a browser, so the web chooses its own copy
 * here, at presentation, and the SDK keeps its message for the CLI.
 */

/** The one sentence a person sees when the Projects service is down. */
export const SERVICE_UNAVAILABLE_MESSAGE =
  'Projects is temporarily unavailable. Try again in a moment.'

const OUTAGE_CODES = new Set(['projects/api-unavailable', 'network/offline'])

/** Infrastructure detail that never belongs on screen: a URL, the CLI, a status. */
const INFRASTRUCTURE_TEXT =
  /https?:\/\/|eight76|`|\(\d{3}\b[^)]*\)|\bprisma|\b(?:ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND)\b|\b(?:TypeError|ReferenceError|SyntaxError):/i

type FailureLike = { code?: string; message?: string | null }

/** True when the error means the service could not be reached at all. */
export function isServiceOutage(
  error: FailureLike | null | undefined
): boolean {
  return Boolean(error?.code && OUTAGE_CODES.has(error.code))
}

/**
 * The message to render for a failed request. An outage, or any message that
 * carries infrastructure detail, becomes the fixed sentence; a domain message
 * such as "Team membership is unavailable." passes through.
 */
export function webErrorMessage(
  error: FailureLike | null | undefined,
  fallback = SERVICE_UNAVAILABLE_MESSAGE
): string {
  if (!error || isServiceOutage(error)) return SERVICE_UNAVAILABLE_MESSAGE
  const message = error.message?.trim()
  if (!message || INFRASTRUCTURE_TEXT.test(message)) return fallback
  return message
}
