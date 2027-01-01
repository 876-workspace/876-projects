import * as repository from './agent-session.repository.js'

/** Whose each session is, as stored, for callers outside agent sessions. */
export function listOwnershipFacts(
  ...args: Parameters<typeof repository.listOwnershipFacts>
) {
  return repository.listOwnershipFacts(...args)
}
