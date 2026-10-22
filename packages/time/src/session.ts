import { composeTimeClient } from './resources'
import { createSessionRuntime, type TimeSessionClientOptions } from './runtime'

export function create876TimeSessionClient(
  options: TimeSessionClientOptions = {}
) {
  return composeTimeClient(createSessionRuntime(options))
}
export type TimeSessionClient = ReturnType<typeof create876TimeSessionClient>
export type { TimeSessionClientOptions } from './runtime'
