import { describe, expect, it } from 'vitest'

import {
  generateMcpToolRegistry,
  generateOpenApiReference,
  generateReference,
} from './doc-generators'

describe('mcp tool registry generator', () => {
  const snapshot = {
    tools: [
      {
        name: 'docs_apply',
        description: 'The one Docs mutation.',
        inputSchema: { type: 'object' },
      },
      { name: 'docs_context', description: 'One bounded Docs read.' },
    ],
  }

  it('renders a stable table sorted by tool name', () => {
    const first = generateMcpToolRegistry(snapshot)
    const reordered = generateMcpToolRegistry({
      tools: [...snapshot.tools].reverse(),
    })
    expect(first.bodyMarkdown).toContain('| `docs_apply` |')
    expect(first.bodyMarkdown).toContain('| `docs_context` |')
    expect(first.bodyMarkdown.indexOf('docs_apply')).toBeLessThan(
      first.bodyMarkdown.indexOf('docs_context')
    )
    expect(reordered.bodyMarkdown).toBe(first.bodyMarkdown)
    expect(reordered.fingerprint).toBe(first.fingerprint)
    expect(first.fingerprint).toMatch(/^fp1:[0-9a-f]{64}$/)
  })

  it('moves the fingerprint on contract change only', () => {
    const base = generateMcpToolRegistry(snapshot).fingerprint
    const changed = generateMcpToolRegistry({
      tools: [
        { ...snapshot.tools[0]!, description: 'Changed.' },
        snapshot.tools[1]!,
      ],
    }).fingerprint
    expect(changed).not.toBe(base)
  })

  it('rejects unknown generators', () => {
    expect(() => generateReference('typedoc' as never, { tools: [] })).toThrow(
      /Unknown Docs generator/
    )
  })
})

describe('openapi generator', () => {
  const snapshot = {
    title: 'Integration API',
    operations: [
      {
        operationId: 'integration.createProject',
        method: 'post',
        path: '/v1/integration/projects',
        summary: 'Create a project.',
        scopes: ['projects:write'],
      },
      {
        operationId: 'integration.listProjects',
        method: 'get',
        path: '/v1/integration/projects',
        summary: 'List projects.',
      },
    ],
  }

  it('renders operations sorted by path and fingerprints the set', () => {
    const first = generateOpenApiReference(snapshot)
    expect(first.bodyMarkdown).toContain('`POST` | `/v1/integration/projects`')
    expect(first.bodyMarkdown).toContain('Scopes: `projects:write`')
    expect(first.fingerprint).toMatch(/^fp1:[0-9a-f]{64}$/)
    const reordered = generateOpenApiReference({
      ...snapshot,
      operations: [...snapshot.operations].reverse(),
    })
    expect(reordered.bodyMarkdown).toBe(first.bodyMarkdown)
    expect(reordered.fingerprint).toBe(first.fingerprint)
  })

  it('moves the fingerprint when an operation changes', () => {
    const base = generateOpenApiReference(snapshot).fingerprint
    const changed = generateOpenApiReference({
      ...snapshot,
      operations: [
        { ...snapshot.operations[0]!, summary: 'Something else.' },
        snapshot.operations[1]!,
      ],
    }).fingerprint
    expect(changed).not.toBe(base)
  })
})
