import { render, screen, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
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
    expect(screen.getByText('Response 403 · Access denied')).toBeTruthy()
    expect(screen.getByText('bearer (projects:write)')).toBeTruthy()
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
})
