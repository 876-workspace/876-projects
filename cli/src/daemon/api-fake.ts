import type { AgentSession } from '@876/projects'

import type { DaemonApi } from './api.js'

export type FakeDaemonApi = Omit<DaemonApi, 'wholeSession'>

/**
 * For tests: a fake API whose `session` already returns the whole session also
 * answers `wholeSession` with it.
 */
export function withWholeSession<T extends DaemonApi = DaemonApi>(
  api: Omit<T, 'wholeSession'>
): T {
  const fake = api as T
  fake.wholeSession = async (executionId) =>
    (await fake.session(executionId)) as unknown as AgentSession | null
  return fake
}
