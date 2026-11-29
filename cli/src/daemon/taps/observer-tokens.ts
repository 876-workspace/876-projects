export interface ObserverCredential {
  id: string
  token: string
  /** Unix epoch seconds when this credential expires. */
  expiresAt: number
}

/**
 * In-memory cache of minted observer credentials keyed by observer id.
 * Tokens stay in memory and are never persisted to the durable outbox.
 */
export class ObserverTokens {
  private readonly credentials = new Map<string, ObserverCredential>()

  get(observerId: string): ObserverCredential | undefined {
    return this.credentials.get(observerId)
  }

  set(observerId: string, cred: ObserverCredential): void {
    this.credentials.set(observerId, cred)
  }

  forget(observerId: string): void {
    this.credentials.delete(observerId)
  }
}
