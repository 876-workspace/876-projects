import * as repository from './agent-session.repository.js'

/** Open sessions on one machine, for callers outside agent sessions. */
export function listOpenOnMachine(
  ...args: Parameters<typeof repository.listOpenOnMachine>
) {
  return repository.listOpenOnMachine(...args)
}

/** Every session of a machine that has a native reference, in pages. */
export function listNativeOnMachine(
  ...args: Parameters<typeof repository.listNativeOnMachine>
) {
  return repository.listNativeOnMachine(...args)
}
