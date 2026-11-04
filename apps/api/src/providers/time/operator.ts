import 'server-only'
import { composeTimeClient } from './resources.js'
import {
  createOperatorRuntime,
  type TimeOperatorClientOptions,
} from './runtime.js'

export function create876TimeOperatorClient(
  options: TimeOperatorClientOptions
) {
  return composeTimeClient(createOperatorRuntime(options))
}
export type TimeOperatorClient = ReturnType<typeof create876TimeOperatorClient>
export type { TimeOperatorClientOptions } from './runtime.js'
