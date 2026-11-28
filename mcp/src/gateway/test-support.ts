import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import type { ServerContext } from '@modelcontextprotocol/server'

import type { Config } from '../config.js'
import type { DelegateToolsOptions } from '../delegate-tools.js'
import { DEFAULT_FEATURES } from '../feature-policy.js'
import { config, createClient } from '../handlers.test-fixtures.js'
import { buildProjectsMcpServerWithRegistry } from '../server.js'
import {
  assertNoLeakedDaemon,
  snapshotDaemonPids,
} from '../test-support/no-leaked-daemon.js'

export const extra = {} as ServerContext

/** A server with every tool, connected to a client over an in-memory transport. */
export async function connectedGateway(
  overrides: Partial<Config> = {},
  delegation: DelegateToolsOptions = { getDaemonClient: async () => null }
) {
  const daemonSnapshot = snapshotDaemonPids()
  const operator = createClient()
  const merged = { ...config, ...overrides }
  const { server, registry } = buildProjectsMcpServerWithRegistry(
    merged,
    operator.client,
    undefined,
    delegation
  )
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'gateway-test', version: '1.0.0' })
  await client.connect(clientTransport)
  return {
    operator: operator.client,
    fetchMock: operator.fetchMock,
    config: merged,
    server,
    registry,
    client,
    close: async () => {
      await client.close()
      await server.close()
      assertNoLeakedDaemon(daemonSnapshot)
    },
  }
}

/** The dependencies a gateway handler takes, for calling it without a transport. */
export const depsOf = (g: {
  registry: import('../operations/index.js').OperationRegistry
  config: Config
}) => ({
  registry: g.registry,
  config: g.config,
  getFeatures: () => DEFAULT_FEATURES,
})

export const textOf = (result: { content?: unknown }, index = 0): string => {
  const block = ((result.content as { type: string; text?: string }[]) ?? [])[
    index
  ]
  return block?.text ?? ''
}

export const allText = (result: { content?: unknown }): string =>
  ((result.content as { text?: string }[]) ?? [])
    .map((block) => block.text ?? '')
    .join('\n')

/** Deep key sort, so two JSON values compare regardless of key order. */
export function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, child]) => [key, sortKeys(child)])
    )
  return value
}
