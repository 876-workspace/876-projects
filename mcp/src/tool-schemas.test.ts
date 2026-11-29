import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'

import { config, createClient } from './handlers.test-fixtures.js'
import { buildProjectsMcpServer } from './server.js'

type JsonObject = { [key: string]: unknown }

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Strict providers (Meta Muse, OpenCode Zen/Go) reject tool schemas whose
// local `$ref` graph contains a cycle with `400 Recursive JSON schemas are
// not currently supported`, failing the whole request. Acyclic `$ref`/`$defs`
// pairs are accepted, so only back edges are reported.
const MAP_KEYWORDS = new Set([
  '$defs',
  'definitions',
  'properties',
  'patternProperties',
  'dependentSchemas',
])
const ARRAY_KEYWORDS = new Set(['allOf', 'anyOf', 'oneOf', 'prefixItems'])
const CHILD_KEYWORDS = new Set([
  'additionalProperties',
  'contains',
  'else',
  'if',
  'items',
  'not',
  'propertyNames',
  'then',
])

function resolveLocalRef(
  root: JsonObject,
  ref: string
): JsonObject | undefined {
  if (!ref.startsWith('#')) return undefined
  let pointer: string
  try {
    pointer = decodeURIComponent(ref.slice(1))
  } catch {
    return undefined
  }
  if (pointer === '') return root
  if (!pointer.startsWith('/')) return undefined
  let node: unknown = root
  for (const rawSegment of pointer.slice(1).split('/')) {
    if (/~(?:[^01]|$)/.test(rawSegment)) return undefined
    const segment = rawSegment.replace(/~1/g, '/').replace(/~0/g, '~')
    if (Array.isArray(node)) {
      if (!/^(?:0|[1-9]\d*)$/.test(segment)) return undefined
      node = node[Number(segment)]
      continue
    }
    if (!isObject(node) || !(segment in node)) return undefined
    node = node[segment]
  }
  return isObject(node) ? node : undefined
}

function childSchemas(node: JsonObject): JsonObject[] {
  const children: JsonObject[] = []
  for (const key of MAP_KEYWORDS) {
    const group = node[key]
    if (!isObject(group)) continue
    for (const child of Object.values(group)) {
      if (isObject(child)) children.push(child)
    }
  }
  for (const key of ARRAY_KEYWORDS) {
    const group = node[key]
    if (!Array.isArray(group)) continue
    for (const child of group) {
      if (isObject(child)) children.push(child)
    }
  }
  for (const key of CHILD_KEYWORDS) {
    const child = node[key]
    if (Array.isArray(child)) {
      for (const entry of child) {
        if (isObject(entry)) children.push(entry)
      }
    } else if (isObject(child)) {
      children.push(child)
    }
  }
  const dependencies = node['dependencies']
  if (isObject(dependencies)) {
    for (const child of Object.values(dependencies)) {
      if (isObject(child)) children.push(child)
    }
  }
  return children
}

function findRefCycle(root: JsonObject): string | null {
  // Iterative DFS over structural edges plus resolved local `$ref` edges.
  // A `$ref` edge landing on a node still on the active path is a cycle.
  const state = new Map<JsonObject, 1 | 2>()
  const stack: Array<{ node: JsonObject; edges: JsonObject[]; index: number }> =
    [{ node: root, edges: [], index: 0 }]
  const edgesOf = (node: JsonObject): JsonObject[] => {
    const edges = childSchemas(node)
    if (typeof node.$ref === 'string') {
      const target = resolveLocalRef(root, node.$ref)
      if (target) edges.push(target)
    }
    return edges
  }
  stack[0].edges = edgesOf(root)
  state.set(root, 1)
  const path: string[] = ['$']
  while (stack.length > 0) {
    const frame = stack[stack.length - 1]
    if (frame.index >= frame.edges.length) {
      state.set(frame.node, 2)
      stack.pop()
      path.pop()
      continue
    }
    const next = frame.edges[frame.index]
    frame.index += 1
    const targetState = state.get(next)
    if (targetState === 1) {
      return [...path, '$ref'].join(' -> ')
    }
    if (targetState === 2) continue
    state.set(next, 1)
    path.push('$')
    stack.push({ node: next, edges: edgesOf(next), index: 0 })
  }
  return null
}

describe('tool schema provider compatibility', () => {
  it('advertises acyclic tool input schemas', async () => {
    const { client: operatorClient } = createClient()
    const server = buildProjectsMcpServer(config, operatorClient)
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair()
    await server.connect(serverTransport)

    const client = new Client({ name: 'test-client', version: '1.0.0' })
    await client.connect(clientTransport)

    const { tools } = await client.listTools()
    expect(tools.length).toBeGreaterThan(0)

    const cyclic: string[] = []
    for (const tool of tools) {
      if (!isObject(tool.inputSchema)) continue
      const cycle = findRefCycle(tool.inputSchema)
      if (cycle) cyclic.push(`${tool.name}: ${cycle}`)
    }
    expect(cyclic).toEqual([])
  })
})
