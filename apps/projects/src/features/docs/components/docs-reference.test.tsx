import { render, screen, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DocsReference, PropertyTable } from './docs-reference'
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
      screen
        .getByRole('link', { name: 'billing/late-fee-not-applicable' })
        .getAttribute('href')
    ).toBe('#error-billing%2Flate-fee-not-applicable')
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
              name: 'docs_context',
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
    expect(screen.getByRole('heading', { name: 'docs_context' })).toBeTruthy()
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
    expect(screen.getByText('403')).toBeTruthy()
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
      process.env.DOCS_STORYBOOK_BASE_URL = 'https://storybook.876.dev/'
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
      expect(link!.getAttribute('href')).toBe('https://storybook.876.dev/')
      expect(screen.getAllByText('label').length).toBeGreaterThan(0)
    } finally {
      if (previous === undefined) delete process.env.DOCS_STORYBOOK_BASE_URL
      else process.env.DOCS_STORYBOOK_BASE_URL = previous
    }
  })
})
