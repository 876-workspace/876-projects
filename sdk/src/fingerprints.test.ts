import { describe, expect, it } from 'vitest'

import {
  fingerprintCliCommand,
  fingerprintConfigSchema,
  fingerprintDataModel,
  fingerprintEventPayload,
  fingerprintJsonContract,
  fingerprintMcpTool,
  fingerprintOpenApiOperation,
  fingerprintSdkSignature,
  fingerprintTextContract,
  fingerprintWorkflowTransitions,
} from './fingerprints.js'

describe('fingerprint engine', () => {
  it('is deterministic and version-prefixed', () => {
    const first = fingerprintJsonContract('mcp-tool', { a: 1 })
    const second = fingerprintJsonContract('mcp-tool', { a: 1 })
    expect(first.fingerprint).toBe(second.fingerprint)
    expect(first.fingerprint.startsWith('fp1:')).toBe(true)
    expect(first.type).toBe('mcp-tool')
  })

  it('ignores key order and JSON formatting', () => {
    const ordered = fingerprintJsonContract('config-schema', {
      type: 'object',
      properties: { b: { type: 'string' }, a: { type: 'number' } },
      required: ['a'],
    })
    const shuffled = fingerprintJsonContract('config-schema', {
      required: ['a'],
      properties: { a: { type: 'number' }, b: { type: 'string' } },
      type: 'object',
    })
    expect(ordered.fingerprint).toBe(shuffled.fingerprint)
  })

  it('moves on semantic change but not on text formatting', () => {
    const base = fingerprintSdkSignature(
      'export function seed(a: string): Promise<void>'
    )
    const reformatted = fingerprintSdkSignature(
      'export function seed(a: string): Promise<void>  \r\n'
    )
    const changed = fingerprintSdkSignature(
      'export function seed(a: number): Promise<void>'
    )
    expect(reformatted.fingerprint).toBe(base.fingerprint)
    expect(changed.fingerprint).not.toBe(base.fingerprint)
  })

  it('namespaces fingerprints by contract kind', () => {
    const payload = { name: 'x' }
    expect(fingerprintJsonContract('mcp-tool', payload).fingerprint).not.toBe(
      fingerprintJsonContract('cli-command', payload).fingerprint
    )
    expect(fingerprintTextContract('sdk-signature', 'x').fingerprint).not.toBe(
      fingerprintTextContract('mcp-tool', 'x').fingerprint
    )
  })

  it('fingerprints OpenAPI operations and MCP tools', () => {
    const operation = {
      method: 'get',
      path: '/projects/{id}',
      operationId: 'getProject',
      responses: { 200: { description: 'ok' } },
    }
    expect(fingerprintOpenApiOperation(operation).fingerprint).toBe(
      fingerprintOpenApiOperation({ ...operation }).fingerprint
    )
    expect(
      fingerprintOpenApiOperation({ ...operation, method: 'post' }).fingerprint
    ).not.toBe(fingerprintOpenApiOperation(operation).fingerprint)

    const tool = {
      name: 'the docs.check workflow',
      description: 'Retrieve one page.',
      inputSchema: { type: 'object', properties: { page: { type: 'string' } } },
    }
    expect(fingerprintMcpTool(tool).fingerprint).toBe(
      fingerprintMcpTool({ ...tool }).fingerprint
    )
    expect(
      fingerprintMcpTool({ ...tool, description: 'Fetch one page.' })
        .fingerprint
    ).not.toBe(fingerprintMcpTool(tool).fingerprint)
  })

  it('fingerprints CLI, config, data model, and event contracts', () => {
    const cli = fingerprintCliCommand({
      name: 'seed',
      args: [{ name: 'org' }],
      options: [{ flag: '--dry' }],
    })
    expect(
      fingerprintCliCommand({
        name: 'seed',
        options: [{ flag: '--dry' }],
        args: [{ name: 'org' }],
      }).fingerprint
    ).toBe(cli.fingerprint)
    expect(
      fingerprintCliCommand({ name: 'seed', args: [{ name: 'project' }] })
        .fingerprint
    ).not.toBe(cli.fingerprint)

    const config = { retry: { type: 'number', default: 3 } }
    expect(fingerprintConfigSchema(config).fingerprint).toBe(
      fingerprintConfigSchema({ ...config }).fingerprint
    )
    expect(
      fingerprintConfigSchema({ retry: { type: 'number', default: 5 } })
        .fingerprint
    ).not.toBe(fingerprintConfigSchema(config).fingerprint)

    const model = { fields: [{ name: 'id', type: 'string' }] }
    expect(fingerprintDataModel(model).fingerprint).toBe(
      fingerprintDataModel({ fields: [{ name: 'id', type: 'string' }] })
        .fingerprint
    )

    const event = { type: 'run.completed', payload: { runId: 'string' } }
    expect(fingerprintEventPayload(event).fingerprint).toBe(
      fingerprintEventPayload({ ...event }).fingerprint
    )
    expect(
      fingerprintEventPayload({ ...event, type: 'run.failed' }).fingerprint
    ).not.toBe(fingerprintEventPayload(event).fingerprint)
  })

  it('fingerprints workflow transition tables order-insensitively', () => {
    const table = {
      states: ['open', 'closed'],
      transitions: [
        { from: 'open', to: 'closed', event: 'close', guard: null },
      ],
    }
    const shuffled = {
      states: ['closed', 'open'],
      transitions: [
        { event: 'close', to: 'closed', from: 'open', guard: null },
      ],
    }
    expect(fingerprintWorkflowTransitions(table).fingerprint).toBe(
      fingerprintWorkflowTransitions(shuffled).fingerprint
    )
    expect(
      fingerprintWorkflowTransitions({
        ...table,
        transitions: [
          { from: 'open', to: 'closed', event: 'close', guard: 'approved' },
        ],
      }).fingerprint
    ).not.toBe(fingerprintWorkflowTransitions(table).fingerprint)
  })
})
