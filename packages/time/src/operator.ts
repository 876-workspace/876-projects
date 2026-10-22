import 'server-only'
import { composeTimeClient } from './resources'
import {
  createOperatorRuntime,
  type TimeOperatorClientOptions,
} from './runtime'

export function create876TimeOperatorClient(
  options: TimeOperatorClientOptions
) {
  return composeTimeClient(createOperatorRuntime(options))
}
export type TimeOperatorClient = ReturnType<typeof create876TimeOperatorClient>
export type { TimeOperatorClientOptions } from './runtime'
