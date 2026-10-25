import 'server-only'
import { composeTimeClient } from './resources.js'
import { createServiceRuntime, type TimeServiceClientOptions } from './runtime.js'

export function create876TimeServiceClient(options: TimeServiceClientOptions) {
  return composeTimeClient(createServiceRuntime(options))
}
export type TimeServiceClient = ReturnType<typeof create876TimeServiceClient>
export type { TimeServiceClientOptions } from './runtime.js'
