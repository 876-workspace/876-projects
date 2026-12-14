import * as repository from './issues.repository.js'

/** Write claim history via the Issue domain without splitting the claim transaction. */
export function recordEarlyClaimRelease(
  ...input: Parameters<typeof repository.recordEarlyClaimRelease>
) {
  return repository.recordEarlyClaimRelease(...input)
}
