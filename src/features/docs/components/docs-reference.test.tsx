import { render, screen, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DocsReference, PropertyTable } from './docs-reference.js'
import type { DocsSection } from '@876/projects/contracts'

afterEach(cleanup)
const generated = (
  rendererKey: NonNullable<DocsSection['generated']>['rendererKey'],
  snapshot: unknown
) => ({
  rendererKey,
  snapshot,
  generatorVersion: '1',
  verifiedSha: 'merged-sha',
})

describe('typed Docs reference', () => {
  it('renders hybrid error coverage, recovery annotations and stable code anchors', () => {
    render(
      <DocsReference
        generated={generated('error-catalog', {
          errors: [
            {
              code: 'billing/late-fee-not-applicable',
              domain: 'billing',
              message: 'Invoice is not eligible.',
              status: 409,
              retryable: false,
              owner: 'billing',
              state: 'active',
              annotation: {
                meaning: 'No eligible overdue balance.',
                trigger: 'An exempt or paid invoice is assessed.',
                recovery: 'Inspect invoice status and exemption.',
                notes: '',
              },
            },
            {
              code: 'billing/old-fee',
              domain: 'billing',
              message: 'Historical fee error.',
              status: 400,
              retryable: null,
              owner: 'billing',
              state: 'removed',
            },
          ],
        })}
      />
    )
    expect(
      screen.getByText('2 errors · 1 documented · 1 need descriptions')
    ).toBeTruthy()
    expect(
      document.getElementById('billing/late-fee-not-applicable')
    ).toBeTruthy()
    expect(document.getElementById('billing/old-fee')).toBeTruthy()
    expect(
      screen
        .getByRole('link', { name: 'billing/late-fee-not-applicable' })
        .getAttribute('href')
    ).toBe('#billing%2Flate-fee-not-applicable')
    expect(
      screen.getByText('Recovery: Inspect invoice status and exemption.')
    ).toBeTruthy()
    expect(screen.getByText(/400 · removed/)).toBeTruthy()
  })

  it('resolves canonical OpenAPI components in native schema references', () => {
    render(
      <PropertyTable
        schema={{ $ref: '#/components/schemas/Assessment' }}
        document={{
          components: {
            schemas: {
              Assessment: {
                type: 'object',
                required: ['created'],
                properties: {
                  created: {
                    type: 'integer',
                    description: 'Number of fee invoices assessed.',
                  },
                },
              },
            },
          },
        }}
      />
    )
    expect(screen.getByText('created')).toBeTruthy()
    expect(screen.getByText('Required')).toBeTruthy()
    expect(screen.getByText('Number of fee invoices assessed.')).toBeTruthy()
  })
  it('resolves local definitions, nullable unions and schema constraints', () => {
    render(
      <PropertyTable
        schema={{
          $defs: {
            Token: {
              type: ['string', 'null'],
              minLength: 3,
              description: 'Authentication token',
            },
          },
          type: 'object',
          properties: { token: { $ref: '#/$defs/Token' } },
        }}
      />
    )
    expect(screen.getByText('token')).toBeTruthy()
    expect(screen.getByText(/Authentication token.*minLength: 3/)).toBeTruthy()
  })
  it('bounds recursive definitions instead of overflowing', () => {
    render(
      <PropertyTable
        schema={{
          $defs: {
            Node: {
              type: 'object',
              properties: { child: { $ref: '#/$defs/Node' } },
            },
          },
          $ref: '#/$defs/Node',
        }}
      />
    )
    expect(screen.getByText(/limited to 200 properties/)).toBeTruthy()
  })
  it('renders nested properties, array children, enums and local requirements', () => {
    render(
      <PropertyTable
        schema={{
          type: 'object',
          required: ['project'],
          properties: {
            project: { type: 'string', description: 'Project identifier' },
            options: {
              type: 'object',
              properties: { mode: { enum: ['read', 'write'] } },
            },
            items: {
              type: 'array',
              items: { type: 'object', properties: { id: { type: 'string' } } },
            },
          },
        }}
      />
    )
    expect(screen.getByText('Project identifier')).toBeTruthy()
    expect(screen.getByText('Required')).toBeTruthy()
    expect(screen.getByText('options.mode')).toBeTruthy()
    expect(screen.getByText('read | write')).toBeTruthy()
    expect(screen.getByText('items[].id')).toBeTruthy()
  })
  it('bounds recursive property previews', () => {
    const schema = {
      type: 'object',
      properties: Object.fromEntries(
        Array.from({ length: 250 }, (_, index) => [
          `field${index}`,
          { type: 'string' },
        ])
      ),
    }
    render(<PropertyTable schema={schema} />)
    expect(screen.getAllByRole('row')).toHaveLength(201)
    expect(screen.getByText(/limited to 200 properties/)).toBeTruthy()
  })
  it('renders MCP input, output and supplied examples without a schema dump', () => {
    render(
      <DocsReference
        generated={generated('mcp-tool-registry', {
          tools: [
            {
              name: 'docs_check',
              description: 'Read the Docs working set.',
              inputSchema: {
                type: 'object',
                properties: { project: { type: 'string' } },
                examples: [{ project: 'demo' }],
              },
              outputSchema: {
                type: 'object',
                properties: {
                  pages: { type: 'array', items: { type: 'string' } },
                },
              },
            },
          ],
        })}
      />
    )
    expect(screen.getByRole('heading', { name: 'docs_check' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Input' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Output' })).toBeTruthy()
    expect(screen.getByText('Examples')).toBeTruthy()
    expect(screen.getByText('project')).toBeTruthy()
  })
  it('renders endpoint parameters, request schemas, response choices and auth', () => {
    render(
      <DocsReference
        generated={generated('openapi', {
          title: 'Projects API',
          operations: [
            {
              operationId: 'createProject',
              method: 'post',
              path: '/projects',
              parameters: [
                {
                  name: 'organization',
                  in: 'header',
                  required: true,
                  schema: { type: 'string' },
                },
              ],
              requestBody: {
                content: {
                  'application/json': {
                    schema: {
                      type: 'object',
                      properties: { title: { type: 'string' } },
                    },
                  },
                },
              },
              responses: {
                '201': { description: 'Created' },
                '403': { description: 'Access denied' },
              },
              security: [{ bearer: ['projects:write'] }],
            },
          ],
        })}
      />
    )
    expect(screen.getByText('POST')).toBeTruthy()
    expect(screen.getByText('/projects')).toBeTruthy()
    expect(screen.getByText('organization')).toBeTruthy()
    // Once in the article's Errors, once among the code panel's statuses.
    expect(screen.getAllByText('403')).toHaveLength(2)
    expect(screen.getByText('No example response yet')).toBeTruthy()
    expect(screen.getByText('Access denied')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Errors' })).toBeTruthy()
    expect(screen.getByText('bearer (scopes: projects:write)')).toBeTruthy()
  })
  it('renders config defaults and data model constraints as tables', () => {
    const { unmount } = render(
      <DocsReference
        generated={generated('config', {
          schemas: [
            {
              name: 'Runtime',
              properties: [{ key: 'MAX_RUNS', type: 'integer', default: 3 }],
            },
          ],
        })}
      />
    )
    expect(screen.getByText('MAX_RUNS')).toBeTruthy()
    expect(screen.getByText('3')).toBeTruthy()
    unmount()
    render(
      <DocsReference
        generated={generated('schema', {
          models: [
            {
              name: 'Project',
              fields: [
                {
                  name: 'slug',
                  type: 'string',
                  required: true,
                  constraints: { unique: true },
                },
              ],
            },
          ],
        })}
      />
    )
    expect(screen.getByText('slug')).toBeTruthy()
    expect(screen.getByText('{"unique":true}')).toBeTruthy()
  })

  it('renders an actionable corruption alert for malformed structured sources', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)
    try {
      render(
        <DocsReference
          generated={generated('openapi', { operations: 'not-a-list' })}
        />
      )
      expect(
        screen.getByText(
          'This generated reference is malformed and cannot be rendered.'
        )
      ).toBeTruthy()
      expect(screen.getByText(/failed validation.*regenerate/)).toBeTruthy()
    } finally {
      consoleError.mockRestore()
    }
  })

  it('renders CLI output samples after arguments and options', () => {
    render(
      <DocsReference
        generated={generated('cli', {
          bin: 'projects',
          commands: [
            {
              name: 'sync',
              description: 'Sync the workspace.',
              args: [{ name: 'target', required: true, type: 'string' }],
              options: [
                { name: '--dry-run', required: false, type: 'boolean' },
              ],
              output: 'Synced 12 issues in 3.2s',
            },
          ],
        })}
      />
    )
    expect(screen.getByRole('heading', { name: 'Output' })).toBeTruthy()
    expect(screen.getByText('Synced 12 issues in 3.2s')).toBeTruthy()
  })

  it('renders TypeDoc symbol kinds next to names', () => {
    render(
      <DocsReference
        generated={generated('typedoc', {
          package: '@876/projects',
          symbols: [
            {
              name: 'mergeMarkdownLines',
              kind: 'function',
              signature:
                'mergeMarkdownLines(base: string, mine: string, live: string): string | null',
              description: 'Three-way Markdown merge.',
            },
          ],
        })}
      />
    )
    expect(screen.getByText('mergeMarkdownLines')).toBeTruthy()
    expect(screen.getByText('function')).toBeTruthy()
    expect(screen.getByText('@876/projects')).toBeTruthy()
  })

  it('links Storybook only when a configured base URL exists', () => {
    vi.unstubAllEnvs()
    const previous = process.env.DOCS_STORYBOOK_BASE_URL
    delete process.env.DOCS_STORYBOOK_BASE_URL
    try {
      const { rerender } = render(
        <DocsReference
          generated={generated('storybook', {
            components: [
              {
                name: 'ProjectsButton',
                stories: [
                  {
                    name: 'primary',
                    props: {
                      type: 'object',
                      properties: { label: { type: 'string' } },
                    },
                  },
                ],
              },
            ],
          })}
        />
      )
      expect(screen.queryByText('Storybook')).toBeNull()
      process.env.DOCS_STORYBOOK_BASE_URL = 'https://storybook.example.com/'
      rerender(
        <DocsReference
          generated={generated('storybook', {
            components: [
              {
                name: 'ProjectsButton',
                stories: [
                  {
                    name: 'primary',
                    props: {
                      type: 'object',
                      properties: { label: { type: 'string' } },
                    },
                  },
                ],
              },
            ],
          })}
        />
      )
      const link = screen.getByText('Storybook').closest('a')
      expect(link).toBeTruthy()
      expect(link!.getAttribute('href')).toBe('https://storybook.example.com/')
      expect(screen.getAllByText('label').length).toBeGreaterThan(0)
    } finally {
      if (previous === undefined) delete process.env.DOCS_STORYBOOK_BASE_URL
      else process.env.DOCS_STORYBOOK_BASE_URL = previous
    }
  })

  it('renders two OpenAPI operations with ids equal to operationId and a curl -X POST example with the JSON body on the right', () => {
    render(
      <DocsReference
        generated={generated('openapi', {
          title: 'Projects API',
          document: {
            servers: [{ url: 'https://api.example.com' }],
          },
          operations: [
            {
              operationId: 'issues-list',
              method: 'get',
              path: '/v1/organizations/{organizationId}/issues',
              summary: 'List issues',
              parameters: [
                {
                  name: 'limit',
                  in: 'query',
                  required: true,
                  example: 25,
                  schema: { type: 'integer' },
                },
              ],
            },
            {
              operationId: 'issues-create',
              method: 'post',
              path: '/v1/organizations/:organizationId/issues',
              summary: 'Create an issue',
              requestBody: {
                content: {
                  'application/json': {
                    example: { title: 'Ship reference sets', priority: 'high' },
                    schema: {
                      type: 'object',
                      properties: {
                        title: { type: 'string' },
                        priority: { type: 'string' },
                      },
                    },
                  },
                },
              },
              responses: {
                '201': {
                  description: 'Created issue',
                  content: {
                    'application/json': {
                      example: { id: 'iss_1', title: 'Ship reference sets' },
                    },
                  },
                },
              },
            },
          ],
        })}
      />
    )
    const listBlock = document.getElementById('issues-list')
    const createBlock = document.getElementById('issues-create')
    expect(listBlock).toBeTruthy()
    expect(createBlock).toBeTruthy()
    const listRight = listBlock!.querySelector('[data-column="right"]')!
    expect(listRight.textContent).toContain(
      'https://api.example.com/v1/organizations/{organizationId}/issues?limit=25'
    )
    const createRight = createBlock!.querySelector('[data-column="right"]')!
    expect(createRight.textContent).toContain('curl -X POST')
    expect(createRight.textContent).toContain(
      'https://api.example.com/v1/organizations/{organizationId}/issues'
    )
    expect(createRight.textContent).toContain('"title": "Ship reference sets"')
    expect(createRight.textContent).toContain('"id": "iss_1"')
  })

  it('renders introduction and authentication blocks when info.description and securitySchemes exist, and omits both when absent', () => {
    const { rerender } = render(
      <DocsReference
        generated={generated('openapi', {
          title: 'Projects API',
          document: {
            info: {
              title: 'Projects Integration API',
              description: 'Manage **Issues** and **Goals** over HTTP.',
            },
            servers: [{ url: 'https://api.example.com' }],
            components: {
              securitySchemes: {
                bearerAuth: {
                  type: 'http',
                  scheme: 'bearer',
                },
              },
            },
          },
          operations: [
            {
              operationId: 'issues-create',
              method: 'post',
              path: '/v1/issues',
              summary: 'Create an issue',
              scopes: ['issues:write'],
            },
          ],
        })}
      />
    )
    const intro = document.getElementById('introduction')
    const auth = document.getElementById('authentication')
    expect(intro).toBeTruthy()
    expect(intro!.textContent).toContain('Projects Integration API')
    expect(intro!.textContent).toContain('Manage Issues and Goals over HTTP.')
    expect(intro!.textContent).toContain('https://api.example.com')
    expect(auth).toBeTruthy()
    expect(auth!.textContent).toContain('bearerAuth')
    expect(auth!.textContent).toContain('http (bearer)')
    expect(auth!.textContent).toContain('issues:write')
    expect(auth!.textContent).toContain('Create an issue')

    rerender(
      <DocsReference
        generated={generated('openapi', {
          title: 'Projects API',
          document: {
            info: { title: 'Projects API' },
          },
          operations: [
            {
              operationId: 'issues-list',
              method: 'get',
              path: '/v1/issues',
            },
          ],
        })}
      />
    )
    expect(document.getElementById('introduction')).toBeNull()
    expect(document.getElementById('authentication')).toBeNull()
    expect(screen.getByText('Not documented yet')).toBeTruthy()
  })

  it('gives each MCP tool an id equal to its name and renders input examples in the right column', () => {
    render(
      <DocsReference
        generated={generated('mcp-tool-registry', {
          tools: [
            {
              name: 'issues_create',
              description: null,
              inputSchema: {
                type: 'object',
                properties: { title: { type: 'string', example: 'Fix bug' } },
              },
            },
          ],
        })}
      />
    )
    const toolBlock = document.getElementById('issues_create')
    expect(toolBlock).toBeTruthy()
    const centre = toolBlock!.querySelector('[data-column="centre"]')!
    const right = toolBlock!.querySelector('[data-column="right"]')!
    expect(centre.textContent).toContain('Not documented yet')
    expect(centre.textContent).toContain('title')
    expect(right.textContent).toContain('"title": "Fix bug"')
  })
})
