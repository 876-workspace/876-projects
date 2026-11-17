import { describe, expect, it } from 'vitest'

import {
  DOC_GENERATOR_NAMES,
  GENERATOR_OWNER,
  generateCliReference,
  generateConfigReference,
  generateDataSchemaReference,
  generateJobRegistryReference,
  generateMcpToolRegistry,
  generateOpenApiReference,
  generateReference,
  generateStorybookReference,
  generateTypeDocReference,
} from './doc-generators.js'
import {
  fingerprintJsonContract,
  fingerprintOpenApiOperation,
} from './fingerprints.js'
import { docsSectionOwnerSchema } from './types/docs.js'

describe('mcp tool registry generator', () => {
  const snapshot = {
    tools: [
      {
        name: 'docs_write',
        description: 'The one Docs mutation.',
        inputSchema: { type: 'object' },
      },
      { name: 'docs_check', description: 'One bounded Docs read.' },
    ],
  }

  it('renders a stable table sorted by tool name', () => {
    const first = generateMcpToolRegistry(snapshot)
    const reordered = generateMcpToolRegistry({
      tools: [...snapshot.tools].reverse(),
    })
    expect(first.bodyMarkdown).toContain('| `docs_write` |')
    expect(first.bodyMarkdown).toContain('| `docs_check` |')
    expect(first.bodyMarkdown.indexOf('docs_check')).toBeLessThan(
      first.bodyMarkdown.indexOf('docs_write')
    )
    expect(reordered.bodyMarkdown).toBe(first.bodyMarkdown)
    expect(reordered.fingerprint).toBe(first.fingerprint)
    expect(first.fingerprint).toMatch(/^fp1:[0-9a-f]{64}$/)
  })

  it('renders operations grouped by resource and moves the fingerprint with them', () => {
    const operations = [
      {
        id: 'run.create',
        resource: 'run',
        action: 'create',
        route: 'api',
        effect: 'write',
        summary: 'Create a Run.',
      },
      {
        id: 'issue.get',
        resource: 'issue',
        action: 'get',
        route: 'api',
        effect: 'read',
        summary: 'Read one Issue.',
        inputSchema: { type: 'object' },
      },
    ]
    const withOps = generateMcpToolRegistry({ ...snapshot, operations })
    const body = withOps.bodyMarkdown
    expect(body).toContain('## Operations')
    expect(body.indexOf('### issue')).toBeLessThan(body.indexOf('### run'))
    expect(body).toContain('| `issue.get` | read | api | Read one Issue. |')
    expect(withOps.fingerprint).not.toBe(
      generateMcpToolRegistry(snapshot).fingerprint
    )
    expect(generateMcpToolRegistry(snapshot).bodyMarkdown).not.toContain(
      '## Operations'
    )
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
    expect(() => generateReference('wiki' as never, { tools: [] })).toThrow(
      /Unknown Docs generator/
    )
  })

  it('rejects invalid snapshots', () => {
    expect(() =>
      generateMcpToolRegistry({ tools: [{ description: 'no name' }] } as never)
    ).toThrow()
    expect(() =>
      generateReference('mcp-tool-registry', { tools: 'nope' })
    ).toThrow()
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

  it('keeps minimal-snapshot fingerprints stable when optional fields are absent', () => {
    const single = {
      title: 'Integration API',
      operations: [
        {
          operationId: 'integration.createProject',
          method: 'post',
          path: '/v1/integration/projects',
          summary: 'Create a project.',
          scopes: ['projects:write'],
        },
      ],
    }
    const first = generateOpenApiReference(single)
    const expected = fingerprintJsonContract('openapi-operation', [
      fingerprintOpenApiOperation({
        operationId: 'integration.createProject',
        method: 'post',
        path: '/v1/integration/projects',
        summary: 'Create a project.',
        scopes: ['projects:write'],
      }).fingerprint,
    ])
    expect(first.fingerprint).toBe(expected.fingerprint)
  })

  it('preserves parameters, schemas and security in fingerprint and body', () => {
    const base = generateOpenApiReference(snapshot)
    const enriched = generateOpenApiReference({
      ...snapshot,
      operations: [
        {
          ...snapshot.operations[0]!,
          parameters: [{ name: 'projectId', in: 'path', required: true }],
          requestBody: { content: { 'application/json': {} } },
          responses: { '200': { description: 'Created.' } },
          security: [{ bearerAuth: [] }],
        },
        snapshot.operations[1]!,
      ],
    })
    expect(enriched.fingerprint).not.toBe(base.fingerprint)
    expect(enriched.bodyMarkdown).toContain('Parameters:')
    expect(enriched.bodyMarkdown).toContain('projectId')
    expect(enriched.bodyMarkdown).toContain('Request body:')
    expect(enriched.bodyMarkdown).toContain('Responses:')
    expect(enriched.bodyMarkdown).toContain('Security:')
    expect(enriched.bodyMarkdown).toContain('bearerAuth')
  })

  it('rejects invalid snapshots', () => {
    expect(() =>
      generateOpenApiReference({
        title: 'Integration API',
        operations: [{ method: 'get', path: '/x' }] as never,
      })
    ).toThrow()
    expect(() => generateReference('openapi', { title: 'x' })).toThrow()
  })
})

describe('typedoc generator', () => {
  const snapshot = {
    package: '@876/projects',
    symbols: [
      {
        name: 'generateReference',
        kind: 'function',
        signature:
          'generateReference(generator: DocGeneratorName, snapshot: unknown): GeneratedReference',
        description: 'Dispatch snapshots to generators by name.',
      },
      {
        name: 'DocsPage',
        kind: 'interface',
        signature: 'interface DocsPage { id: string }',
      },
    ],
  } as const

  it('renders symbols sorted by name with a stable fingerprint', () => {
    const first = generateTypeDocReference({
      package: snapshot.package,
      symbols: [...snapshot.symbols],
    })
    expect(first.bodyMarkdown).toContain('| `DocsPage` |')
    expect(first.bodyMarkdown).toContain('```ts')
    expect(first.bodyMarkdown).toContain('interface DocsPage { id: string }')
    expect(first.fingerprint).toMatch(/^fp1:[0-9a-f]{64}$/)
    const reordered = generateTypeDocReference({
      package: snapshot.package,
      symbols: [...snapshot.symbols].reverse(),
    })
    expect(reordered.bodyMarkdown).toBe(first.bodyMarkdown)
    expect(reordered.fingerprint).toBe(first.fingerprint)
  })

  it('moves the fingerprint when a signature changes', () => {
    const base = generateTypeDocReference({
      package: snapshot.package,
      symbols: [...snapshot.symbols],
    }).fingerprint
    const changed = generateTypeDocReference({
      package: snapshot.package,
      symbols: [
        { ...snapshot.symbols[0]!, signature: 'generateReference(): void' },
        { ...snapshot.symbols[1]! },
      ],
    }).fingerprint
    expect(changed).not.toBe(base)
  })

  it('rejects invalid snapshots', () => {
    expect(() =>
      generateTypeDocReference({ symbols: [{ name: 'x' }] } as never)
    ).toThrow()
    expect(() => generateReference('typedoc', { symbols: 'nope' })).toThrow()
  })
})

describe('cli generator', () => {
  const snapshot = {
    bin: 'eight76',
    commands: [
      {
        name: 'docs refresh',
        description: 'Regenerate machine facts.',
        options: { properties: { verify: { type: 'boolean' } } },
      },
      { name: 'docs status', description: 'Show docs health.' },
    ],
  }

  it('renders commands sorted by name with a stable fingerprint', () => {
    const first = generateCliReference(snapshot)
    expect(first.bodyMarkdown).toContain('| `docs refresh` |')
    expect(first.bodyMarkdown).toContain('Options:')
    expect(first.fingerprint).toMatch(/^fp1:[0-9a-f]{64}$/)
    const reordered = generateCliReference({
      ...snapshot,
      commands: [...snapshot.commands].reverse(),
    })
    expect(reordered.bodyMarkdown).toBe(first.bodyMarkdown)
    expect(reordered.fingerprint).toBe(first.fingerprint)
  })

  it('moves the fingerprint when args, options or output change', () => {
    const base = generateCliReference(snapshot).fingerprint
    const changed = generateCliReference({
      ...snapshot,
      commands: [
        { ...snapshot.commands[0]!, output: { type: 'string' } },
        snapshot.commands[1]!,
      ],
    }).fingerprint
    expect(changed).not.toBe(base)
  })

  it('rejects invalid snapshots', () => {
    expect(() =>
      generateCliReference({ commands: [{ description: 'x' }] } as never)
    ).toThrow()
    expect(() => generateReference('cli', { commands: 'nope' })).toThrow()
  })
})

describe('config generator', () => {
  const snapshot = {
    schemas: [
      {
        name: 'docs.config',
        description: 'Docs engine tuning.',
        properties: [
          { key: 'tier', type: 'number', required: true, default: 2 },
          { key: 'mode', type: 'string', default: 'standard' },
        ],
      },
    ],
  }

  it('renders schemas sorted by name with a stable fingerprint', () => {
    const first = generateConfigReference(snapshot)
    expect(first.bodyMarkdown).toContain('### `docs.config`')
    expect(first.bodyMarkdown).toContain('| `tier` | number | yes | 2 |')
    expect(first.fingerprint).toMatch(/^fp1:[0-9a-f]{64}$/)
    const reordered = generateConfigReference({
      schemas: [
        {
          ...snapshot.schemas[0]!,
          properties: [...snapshot.schemas[0]!.properties].reverse(),
        },
      ],
    })
    expect(reordered.bodyMarkdown).toBe(first.bodyMarkdown)
    expect(reordered.fingerprint).toBe(first.fingerprint)
  })

  it('moves the fingerprint when a type or default changes', () => {
    const base = generateConfigReference(snapshot).fingerprint
    const changedType = generateConfigReference({
      schemas: [
        {
          ...snapshot.schemas[0]!,
          properties: [
            { ...snapshot.schemas[0]!.properties[0]!, type: 'string' },
            snapshot.schemas[0]!.properties[1]!,
          ],
        },
      ],
    }).fingerprint
    const changedDefault = generateConfigReference({
      schemas: [
        {
          ...snapshot.schemas[0]!,
          properties: [
            { ...snapshot.schemas[0]!.properties[0]!, default: 3 },
            snapshot.schemas[0]!.properties[1]!,
          ],
        },
      ],
    }).fingerprint
    expect(changedType).not.toBe(base)
    expect(changedDefault).not.toBe(base)
  })

  it('rejects invalid snapshots', () => {
    expect(() =>
      generateConfigReference({
        schemas: [{ name: 'x', properties: [{ key: 'y' }] }],
      } as never)
    ).toThrow()
    expect(() => generateReference('config', { schemas: 'nope' })).toThrow()
  })
})

describe('data schema generator', () => {
  const snapshot = {
    models: [
      {
        name: 'DocsSection',
        description: 'One rendered docs unit.',
        fields: [
          { name: 'key', type: 'string', required: true },
          { name: 'order', type: 'number' },
        ],
      },
    ],
  }

  it('renders models sorted by name with a stable fingerprint', () => {
    const first = generateDataSchemaReference(snapshot)
    expect(first.bodyMarkdown).toContain('### `DocsSection`')
    expect(first.bodyMarkdown).toContain('| `key` | string | yes |')
    expect(first.fingerprint).toMatch(/^fp1:[0-9a-f]{64}$/)
    const reordered = generateDataSchemaReference({
      models: [
        {
          ...snapshot.models[0]!,
          fields: [...snapshot.models[0]!.fields].reverse(),
        },
      ],
    })
    expect(reordered.bodyMarkdown).toBe(first.bodyMarkdown)
    expect(reordered.fingerprint).toBe(first.fingerprint)
  })

  it('moves the fingerprint when a field type changes', () => {
    const base = generateDataSchemaReference(snapshot).fingerprint
    const changed = generateDataSchemaReference({
      models: [
        {
          ...snapshot.models[0]!,
          fields: [
            { ...snapshot.models[0]!.fields[0]!, type: 'number' },
            snapshot.models[0]!.fields[1]!,
          ],
        },
      ],
    }).fingerprint
    expect(changed).not.toBe(base)
  })

  it('rejects invalid snapshots', () => {
    expect(() =>
      generateDataSchemaReference({
        models: [{ name: 'x', fields: [{ name: 'y' }] }],
      } as never)
    ).toThrow()
    expect(() => generateReference('schema', { models: 'nope' })).toThrow()
  })
})

describe('job registry generator', () => {
  const snapshot = {
    jobs: [
      {
        name: 'docs.refresh',
        description: 'Regenerate generated sections.',
        schedule: 'hourly',
        payload: { properties: { sectionId: { type: 'string' } } },
      },
      { name: 'docs.backfill', description: 'Queue missing coverage.' },
    ],
  }

  it('renders jobs sorted by name with a stable fingerprint', () => {
    const first = generateJobRegistryReference(snapshot)
    expect(first.bodyMarkdown).toContain('| `docs.backfill` |')
    expect(first.bodyMarkdown).toContain('Schedule: `hourly`.')
    expect(first.bodyMarkdown).toContain('Payload:')
    expect(first.fingerprint).toMatch(/^fp1:[0-9a-f]{64}$/)
    const reordered = generateJobRegistryReference({
      jobs: [...snapshot.jobs].reverse(),
    })
    expect(reordered.bodyMarkdown).toBe(first.bodyMarkdown)
    expect(reordered.fingerprint).toBe(first.fingerprint)
  })

  it('moves the fingerprint when a payload changes', () => {
    const base = generateJobRegistryReference(snapshot).fingerprint
    const changed = generateJobRegistryReference({
      jobs: [
        { ...snapshot.jobs[0]!, payload: { properties: {} } },
        snapshot.jobs[1]!,
      ],
    }).fingerprint
    expect(changed).not.toBe(base)
  })

  it('rejects invalid snapshots', () => {
    expect(() =>
      generateJobRegistryReference({ jobs: [{ schedule: 'x' }] } as never)
    ).toThrow()
    expect(() => generateReference('job-registry', { jobs: 'nope' })).toThrow()
  })
})

describe('storybook generator', () => {
  const snapshot = {
    components: [
      {
        name: 'DocsReader',
        description: 'Renders a docs page.',
        stories: [
          { name: 'Default', props: { pageKey: 'live-overview' } },
          { name: 'Empty', description: 'No sections yet.' },
        ],
      },
    ],
  }

  it('renders components sorted by name with a stable fingerprint', () => {
    const first = generateStorybookReference(snapshot)
    expect(first.bodyMarkdown).toContain('### `DocsReader`')
    expect(first.bodyMarkdown).toContain('| `Default` |')
    expect(first.bodyMarkdown).toContain('pageKey')
    expect(first.fingerprint).toMatch(/^fp1:[0-9a-f]{64}$/)
    const reordered = generateStorybookReference({
      components: [
        {
          ...snapshot.components[0]!,
          stories: [...snapshot.components[0]!.stories].reverse(),
        },
      ],
    })
    expect(reordered.bodyMarkdown).toBe(first.bodyMarkdown)
    expect(reordered.fingerprint).toBe(first.fingerprint)
  })

  it('moves the fingerprint when story props change', () => {
    const base = generateStorybookReference(snapshot).fingerprint
    const changed = generateStorybookReference({
      components: [
        {
          ...snapshot.components[0]!,
          stories: [
            {
              ...snapshot.components[0]!.stories[0]!,
              props: { pageKey: 'other' },
            },
            snapshot.components[0]!.stories[1]!,
          ],
        },
      ],
    }).fingerprint
    expect(changed).not.toBe(base)
  })

  it('rejects invalid snapshots', () => {
    expect(() =>
      generateStorybookReference({
        components: [{ name: 'x', stories: [{ props: {} }] }],
      } as never)
    ).toThrow()
    expect(() =>
      generateReference('storybook', { components: 'nope' })
    ).toThrow()
  })
})

describe('generator registry', () => {
  it('exposes every family through generateReference with contract fingerprints', () => {
    const snapshots: Record<(typeof DOC_GENERATOR_NAMES)[number], unknown> = {
      'mcp-tool-registry': { tools: [{ name: 'docs_check' }] },
      'error-catalog': {
        errors: [
          {
            code: 'billing/unpaid',
            domain: 'billing',
            message: 'Unpaid',
            status: 409,
            retryable: false,
            owner: 'billing',
            state: 'active',
          },
        ],
      },
      openapi: {
        title: 'API',
        operations: [{ operationId: 'a.b', method: 'get', path: '/a' }],
      },
      typedoc: {
        symbols: [{ name: 'f', signature: 'f(): void' }],
      },
      cli: { commands: [{ name: 'run' }] },
      config: {
        schemas: [{ name: 's', properties: [{ key: 'k', type: 'string' }] }],
      },
      schema: {
        models: [{ name: 'M', fields: [{ name: 'f', type: 'string' }] }],
      },
      'job-registry': { jobs: [{ name: 'j' }] },
      storybook: { components: [{ name: 'C', stories: [{ name: 'S' }] }] },
    }
    for (const name of DOC_GENERATOR_NAMES) {
      const reference = generateReference(name, snapshots[name])
      expect(reference.generator).toBe(name)
      expect(reference.generatorVersion).toMatch(/^\d+$/)
      expect(reference.fingerprint).toMatch(/^fp1:[0-9a-f]{64}$/)
      expect(reference.bodyMarkdown).toContain('Do not edit by hand.')
    }
  })

  it('maps every generator to a valid docs section owner', () => {
    expect(Object.keys(GENERATOR_OWNER).sort()).toEqual(
      [...DOC_GENERATOR_NAMES].sort()
    )
    for (const owner of Object.values(GENERATOR_OWNER))
      expect(() => docsSectionOwnerSchema.parse(owner)).not.toThrow()
  })
})
