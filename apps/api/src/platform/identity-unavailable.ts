/**
 * Thrown when the identity plane cannot be reached or is misconfigured.
 * Callers map this to a 503: an identity outage must read as an outage, never
 * as a denial and never as an acceptance.
 *
 * A hosted identity provider is built against the public provider contract and
 * throws its own class of the same name, so `instanceof` matches by name: a
 * prototype check made every hosted outage an unhandled 500.
 */
export class SessionIdentityUnavailable extends Error {
  constructor(message = 'The identity service could not be reached.') {
    super(message)
    this.name = 'SessionIdentityUnavailable'
  }

  static [Symbol.hasInstance](value: unknown): boolean {
    return value instanceof Error && value.name === 'SessionIdentityUnavailable'
  }
}
