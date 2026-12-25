import * as repository from './agent-session.repository.js'

/** Open sessions on one machine, for callers outside agent sessions. */
export function listOpenOnMachine(
  ...args: Parameters<typeof repository.listOpenOnMachine>
) {
  return repository.listOpenOnMachine(...args)
}
