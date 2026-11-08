/**
 * Thrown when the identity plane cannot be reached or is misconfigured.
 * Callers map this to a 503: an identity outage must read as an outage, never
 * as a denial and never as an acceptance.
 */
export class SessionIdentityUnavailable extends Error {
  constructor(message = 'The identity service could not be reached.') {
    super(message)
    this.name = 'SessionIdentityUnavailable'
  }
}
