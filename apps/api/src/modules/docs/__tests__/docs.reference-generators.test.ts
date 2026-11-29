import { describe, expect, it } from 'vitest'
import { validateMarkdoc } from '@876/projects/docs-markdoc'
import { DOC_GENERATOR_NAMES } from '@876/projects/contracts'

import {
  buildCliFormula,
  buildErrorCatalogFormula,
  buildMcpToolFormula,
  buildOpenApiFormula,
  buildPrismaCollectorFormula,
  buildReferenceFormulaBody,
  buildSchemaFormula,
  buildTypeDocCollectorFormula,
  buildTypeDocFormula,
} from '../docs.reference-generators.js'

function expectValidMarkdoc(markdown: string) {
  const result = validateMarkdoc(markdown)
  expect(
    result.errors,
    `Expected valid Markdoc, got errors: ${JSON.stringify(result.errors, null, 2)}`
  ).toEqual([])
}

describe('docs.reference-generators (§3.1 formulas)', () => {
  it('emits §3.1 #1 resource object and #2 API method fields for OpenAPI snapshots', () => {
    const snapshot = {
      title: 'Billing API',
      document: {
        info: {
          title: 'Billing API',
          description: 'Manage customers and invoices over HTTP.',
        },
        servers: [
          { url: 'http://localhost:4000' },
          { url: 'https://api.example.org' },
        ],
        components: {
          securitySchemes: {
            bearerAuth: { type: 'http', scheme: 'bearer' },
          },
          schemas: {
            Customer: {
              type: 'object',
              description: 'A billed customer.',
              required: ['id', 'email'],
              properties: {
                email: {
                  type: 'string',
                  description: 'Primary billing email.',
                },
                id: {
                  type: 'string',
                  description: 'Unique identifier.',
                },
                status: {
                  type: 'string',
                  enum: ['active', 'delinquent'],
                  default: 'active',
                  description: 'Account standing.',
                },
              },
            },
          },
        },
      },
      operations: [
        {
          operationId: 'customers.create',
          method: 'post',
          path: '/v1/customers',
          summary: 'Create a customer',
          dataScope: 'Current organization',
          scopes: ['customers:write'],
          parameters: [
            {
              name: 'Idempotency-Key',
              in: 'header',
              required: false,
              schema: { type: 'string' },
              description: 'Prevents duplicate creation.',
            },
          ],
          requestBody: {
            content: {
              'application/json': {
                example: { email: 'ada@example.com' },
                schema: {
                  type: 'object',
                  required: ['email'],
                  properties: {
                    email: {
                      type: 'string',
                      description: 'Customer email address.',
                    },
                    address: {
                      type: 'object',
                      description: 'Billing address.',
                      properties: {
                        city: { type: 'string', description: 'City name.' },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            '201': {
              description: 'Created customer',
              content: {
                'application/json': {
                  example: { id: 'cus_1', email: 'ada@example.com' },
                  schema: { $ref: '#/components/schemas/Customer' },
                },
              },
            },
            '409': {
              description: 'Email already exists',
              'x-error-codes': ['customer/email_in_use'],
            },
          },
          sideEffects: ['Emits customer.created webhook event.'],
          examples: [
            {
              language: 'ts',
              title: 'Node SDK',
              code: "await client.customers.create({ email: 'ada@example.com' })",
            },
          ],
        },
      ],
    }

    const out = buildOpenApiFormula(snapshot)

    // Unlabelled localhost server is excluded; remote server is kept (D08).
    expect(out.servers).toEqual([
      { url: 'https://api.example.org', local: false },
    ])

    // §3.1 #1 Resource object: `id` first, then alphabetical.
    expect(out.resourceObjects).toHaveLength(1)
    expect(out.resourceObjects[0]!.title).toBe('The Customer object')
    expect(out.resourceObjects[0]!.attributes.map((a) => a.name)).toEqual([
      'id',
      'email',
      'status',
    ])
    expect(out.resourceObjects[0]!.sampleJson).toMatchObject({
      id: expect.any(String),
      status: 'active',
    })

    // §3.1 #2 Operation fields
    expect(out.operations).toHaveLength(1)
    const op = out.operations[0]!
    expect(op.method).toBe('POST')
    expect(op.path).toBe('/v1/customers')
    expect(op.auth).toContain('bearerAuth')
    expect(op.dataScope).toBe('Current organization')
    expect(op.parameters.map((p) => [p.name, p.in])).toEqual([
      ['Idempotency-Key', 'header'],
      ['email', 'body'],
      ['address', 'body'],
    ])
    expect(op.parameters[2]!.children.map((c) => c.name)).toEqual(['city'])
    expect(op.returns.map((r) => r.status)).toEqual(['201', '409'])
    expect(op.errors).toEqual([
      {
        code: 'customer/email_in_use',
        status: 409,
        retryable: false,
        trigger: 'Email already exists',
      },
    ])
    expect(op.sideEffects).toEqual(['Emits customer.created webhook event.'])
    expect(op.codePanel.map((c) => [c.language, c.kind, c.panel])).toEqual([
      ['curl', 'request', 'aside'],
      ['ts', 'request', 'aside'],
      ['json', 'response', 'aside'],
    ])
    expect(op.codePanel[0]!.code).toContain(
      'https://api.example.org/v1/customers'
    )
    expect(op.codePanel[0]!.code).not.toContain('localhost')

    expectValidMarkdoc(out.bodyMarkdown)
    expect(out.bodyMarkdown).toContain('{% endpoint ')
    expect(out.bodyMarkdown).toContain('{% attribute name="email"')
    expect(out.bodyMarkdown).toContain('{% returns status=201')
    expect(out.bodyMarkdown).toContain('{% error code="customer/email_in_use"')
    expect(out.bodyMarkdown).toContain('{% side-effects ')
  })

  it('emits §3.1 #3 SDK method and #1 SDK resource fields for TypeDoc snapshots', () => {
    const out = buildTypeDocFormula({
      package: '@876/projects',
      symbols: [
        {
          name: 'customers.create',
          kind: 'function',
          signature:
            'client.customers.create(params: CreateCustomerParams): Promise<Customer>',
          description: 'Creates a customer in the active workspace.',
          since: '1.4.0',
          parameters: [
            {
              name: 'params.email',
              type: 'string',
              required: true,
              description: 'Primary billing email.',
            },
            {
              name: 'params.currency',
              type: 'string',
              required: false,
              default: 'USD',
              description: 'Default currency code.',
            },
          ],
          returns: {
            type: 'Promise<Customer>',
            description: 'Resolves to the created Customer object.',
            example: { id: 'cus_1', email: 'ada@example.com' },
          },
          errors: [
            {
              code: 'customer/email_in_use',
              when: 'Email already registered.',
            },
          ],
          examples: [
            {
              language: 'ts',
              title: 'TypeScript',
              code: "const c = await client.customers.create({ email: 'ada@example.com' })",
            },
          ],
          source: 'sdk/src/resources/customers.ts#create:42',
        },
      ],
    })

    expect(out.package).toBe('@876/projects')
    expect(out.symbols).toHaveLength(1)
    const sym = out.symbols[0]!
    expect(sym.since).toBe('1.4.0')
    expect(sym.async).toBe(true)
    expect(sym.parameters.map((p) => p.name)).toEqual([
      'params.email',
      'params.currency',
    ])
    expect(sym.parameters[1]!.default).toBe('USD')
    expect(sym.returns).toEqual({
      type: 'Promise<Customer>',
      description: 'Resolves to the created Customer object.',
      attributes: [],
    })
    expect(sym.source).toEqual({
      path: 'sdk/src/resources/customers.ts',
      symbol: 'create',
      line: 42,
      role: 'owner',
    })
    expect(sym.codePanel.map((c) => [c.language, c.kind])).toEqual([
      ['ts', 'request'],
      ['json', 'response'],
    ])

    expectValidMarkdoc(out.bodyMarkdown)
    expect(out.bodyMarkdown).toContain('{% method ')
    expect(out.bodyMarkdown).toContain('since="1.4.0"')
    expect(out.bodyMarkdown).toContain(
      '{% source path="sdk/src/resources/customers.ts"'
    )

    // Collector-format TypeDoc projection (§3.1 #1 resource + #3 method)
    const collected = buildTypeDocCollectorFormula({
      package: { name: '@876/projects', version: '0.5.0' },
      resources: [
        {
          name: 'releases',
          importPath: '@876/projects',
          object: [
            {
              name: 'version',
              type: 'string',
              required: true,
              nullable: false,
              description: 'Semantic version.',
            },
            {
              name: 'id',
              type: 'string',
              required: true,
              nullable: false,
              description: 'Release id.',
            },
          ],
          methods: [
            {
              name: 'create',
              signature:
                'releases.create(input: CreateRelease): Promise<Release>',
              parameters: [
                {
                  name: 'input',
                  type: 'CreateRelease',
                  required: true,
                  default: null,
                  description: 'Release input.',
                },
              ],
              returns: {
                type: 'Promise<Release>',
                description: 'Created release.',
              },
              source: 'sdk/src/resources/releases.ts',
            },
          ],
        },
      ],
    })
    expect(collected.resources[0]!.attributes.map((a) => a.name)).toEqual([
      'id',
      'version',
    ])
    expect(collected.methods[0]!.name).toBe('releases.create')
    expect(collected.methods[0]!.since).toBe('0.5.0')
  })

  it('emits §3.3 #9 Internals entity fields for Prisma / data schema snapshots', () => {
    const out = buildPrismaCollectorFormula(
      {
        dialect: 'prisma',
        models: [
          {
            name: 'Invoice',
            table: 'billing_invoices',
            fields: [
              {
                name: 'status',
                type: 'String',
                nullable: false,
                list: false,
                default: 'draft',
                attributes: ['@default("draft")'],
              },
              {
                name: 'id',
                type: 'String',
                nullable: false,
                list: false,
                default: 'cuid()',
                attributes: ['@id'],
              },
              {
                name: 'paidAt',
                type: 'DateTime',
                nullable: true,
                list: false,
                default: null,
                attributes: [],
              },
            ],
            relations: [
              { field: 'customer', target: 'Customer', onDelete: 'Restrict' },
            ],
            indexes: [
              { kind: 'id', fields: ['id'] },
              { kind: 'unique', fields: ['tenantId', 'number'] },
            ],
          },
        ],
      },
      'apps/api/prisma/schema/billing.prisma'
    )

    expect(out.models).toHaveLength(1)
    const model = out.models[0]!
    expect(model.title).toBe('The Invoice entity')
    expect(model.table).toBe('billing_invoices')
    // `id` first, then alphabetical.
    expect(model.attributes.map((a) => a.name)).toEqual([
      'id',
      'paidAt',
      'status',
    ])
    expect(model.attributes[1]!.nullable).toBe(true)
    expect(model.relations).toEqual([
      { field: 'customer', target: 'Customer', onDelete: 'Restrict' },
    ])
    expect(model.indexes).toEqual(['id(id)', 'unique(tenantId, number)'])
    expect(model.constraints).toContain(
      'customer -> Customer (onDelete: Restrict)'
    )
    expect(model.source).toEqual({
      path: 'apps/api/prisma/schema/billing.prisma',
      symbol: 'Invoice',
      role: 'owner',
    })
    expect(model.codePanel).toHaveLength(1)
    expect(model.codePanel[0]!.language).toBe('json')

    expectValidMarkdoc(out.bodyMarkdown)
    expect(out.bodyMarkdown).toContain('{% entity name="Invoice"')
    expect(out.bodyMarkdown).toContain(
      '{% source path="apps/api/prisma/schema/billing.prisma"'
    )

    // Direct schema snapshot with PII, secret, dataHandling
    const rich = buildSchemaFormula({
      models: [
        {
          name: 'ApiKey',
          table: 'api_keys',
          owner: 'identity-api',
          description: 'Hashed credentials.',
          dataHandling: 'Stores SHA-256 hash only; raw key is never persisted.',
          fields: [
            {
              name: 'secretHash',
              type: 'string',
              required: true,
              secret: true,
              default: 'should-be-masked',
            },
            { name: 'id', type: 'string', required: true },
          ],
        },
      ],
    })
    expect(rich.models[0]!.codePanel[0]!.code).toContain('<SECRET_VALUE>')
    expect(rich.models[0]!.codePanel[0]!.code).not.toContain('should-be-masked')
    expectValidMarkdoc(rich.bodyMarkdown)
  })

  it('emits §3.4 #15 Error catalogue fields with filterable domains and thrownBy sources', () => {
    const out = buildErrorCatalogFormula({
      errors: [
        {
          code: 'rate_limit/exceeded',
          domain: 'platform',
          message: 'Too many requests.',
          status: 429,
          retryable: true,
          owner: 'platform',
          state: 'active',
          thrownBy: [
            {
              path: 'apps/api/src/http/rate-limit.ts',
              symbol: 'enforceRateLimit',
              line: 27,
            },
          ],
          annotation: {
            meaning: 'Caller exceeded burst quota.',
            trigger: 'More than 100 requests per minute.',
            recovery: 'Respect the Retry-After header and retry with backoff.',
            notes: '',
          },
        },
        {
          code: 'billing/old-code',
          domain: 'billing',
          message: 'Deprecated error.',
          status: 400,
          retryable: false,
          owner: 'billing',
          state: 'renamed',
          renamedTo: 'billing/invoice-locked',
        },
      ],
    })

    expect(out.total).toBe(2)
    expect(out.documented).toBe(1)
    expect(out.domains).toEqual(['billing', 'platform'])
    expect(out.errors[0]!.code).toBe('billing/old-code')
    expect(out.errors[0]!.renamedTo).toBe('billing/invoice-locked')
    expect(out.errors[1]!.thrownBy).toEqual([
      {
        path: 'apps/api/src/http/rate-limit.ts',
        symbol: 'enforceRateLimit',
        line: 27,
        role: 'enforcer',
      },
    ])

    expectValidMarkdoc(out.bodyMarkdown)
    expect(out.bodyMarkdown).toContain(
      '{% errors title="Error codes" searchable=true %}'
    )
    expect(out.bodyMarkdown).toContain(
      '{% error code="rate_limit/exceeded" status=429 retryable=true'
    )
    expect(out.bodyMarkdown).toContain(
      '{% source path="apps/api/src/http/rate-limit.ts"'
    )
  })

  it('emits §3.1 #6 MCP tool and registry operation fields matching mcp/src/operations contracts', () => {
    const out = buildMcpToolFormula({
      tools: [
        {
          name: 'projects_write',
          description: 'Mutate project work items, plans, or docs.',
          inputSchema: {
            type: 'object',
            required: ['operation', 'input'],
            properties: {
              operation: {
                type: 'string',
                description: 'Registered operation id such as issue.create.',
              },
              input: {
                type: 'object',
                description: 'Operation input payload.',
                properties: {
                  title: { type: 'string', description: 'Record title.' },
                },
              },
            },
          },
          outputSchema: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Mutated record id.' },
            },
          },
          sequencing:
            'Call projects_describe first when unsure of input fields.',
          sideEffects: [
            'Persists changes in Projects API and records audit activity.',
          ],
        },
      ],
      operations: [
        {
          id: 'issue.create',
          resource: 'issue',
          action: 'create',
          route: 'write',
          effect: 'write',
          summary: 'Create a project issue.',
          inputSchema: {
            type: 'object',
            required: ['project', 'title'],
            properties: {
              project: { type: 'string', description: 'Project key or id.' },
              title: { type: 'string', description: 'Issue title.' },
            },
          },
        },
        {
          id: 'agent_routing.config',
          resource: 'agent_routing',
          action: 'config',
          route: 'cli',
          effect: 'write',
          summary: 'Configure model routing rules.',
          cli: 'eight76 routing set',
        },
      ],
    })

    expect(out.tools).toHaveLength(1)
    const tool = out.tools[0]!
    expect(tool.name).toBe('projects_write')
    expect(tool.title).toBeTruthy()
    expect(tool.input.map((a) => a.name)).toEqual(['operation', 'input'])
    expect(tool.input[1]!.children.map((a) => a.name)).toEqual(['title'])
    expect(tool.output.map((a) => a.name)).toEqual(['id'])
    expect(tool.sequencing).toContain('projects_describe')
    expect(tool.sideEffects).toHaveLength(1)
    expect(tool.codePanel.map((c) => c.kind)).toEqual(['request', 'response'])

    expect(out.operations.map((o) => o.id)).toEqual([
      'agent_routing.config',
      'issue.create',
    ])
    expect(out.operations[0]!.cli).toBe('eight76 routing set')
    expect(out.operations[0]!.codePanel[0]!.language).toBe('bash')
    expect(out.operations[1]!.input.map((a) => a.name)).toEqual([
      'project',
      'title',
    ])

    expectValidMarkdoc(out.bodyMarkdown)
    expect(out.bodyMarkdown).toContain('{% method name="projects_write"')
    expect(out.bodyMarkdown).toContain('kind="mcp"')
    expect(out.bodyMarkdown).toContain('{% side-effects ')
  })

  it('emits §3.1 #7 CLI command fields and deterministic valid Markdoc across all 9 DOC_GENERATOR_NAMES', () => {
    const cliOut = buildCliFormula({
      bin: 'eight76',
      commands: [
        {
          name: 'docs check',
          description: 'Validate local docs changes.',
          usage: 'eight76 docs check [paths...]',
          args: [
            {
              name: 'paths',
              type: 'string[]',
              required: false,
              description: 'Changed file paths.',
            },
          ],
          options: [
            {
              name: '--strict',
              type: 'boolean',
              default: false,
              description: 'Fail on warnings.',
            },
          ],
          env: [
            { name: 'EIGHT76_API_URL', description: 'Projects API base URL.' },
          ],
          exitCodes: [
            { code: 0, meaning: 'All checks passed.' },
            { code: 1, meaning: 'Validation errors found.' },
          ],
          output: 'Checked 4 pages: 0 errors',
        },
      ],
    })
    expect(cliOut.commands[0]!.usage).toBe('eight76 docs check [paths...]')
    expect(cliOut.commands[0]!.arguments[0]!.in).toBe('arg')
    expect(cliOut.commands[0]!.flags[0]!.in).toBe('flag')
    expect(cliOut.commands[0]!.env[0]!.in).toBe('env')
    expect(cliOut.commands[0]!.exitCodes).toHaveLength(2)
    expect(cliOut.commands[0]!.codePanel.map((c) => c.kind)).toEqual([
      'request',
      'response',
    ])
    expectValidMarkdoc(cliOut.bodyMarkdown)

    const samples: Record<(typeof DOC_GENERATOR_NAMES)[number], unknown> = {
      'error-catalog': {
        errors: [
          {
            code: 'a/b',
            domain: 'a',
            message: 'Bad input.',
            status: 400,
            retryable: false,
            owner: 'core',
            state: 'active',
          },
        ],
      },
      'mcp-tool-registry': {
        tools: [{ name: 'docs_check', description: 'Check docs.' }],
      },
      openapi: {
        title: 'Demo',
        operations: [
          {
            operationId: 'ping',
            method: 'get',
            path: '/ping',
            summary: 'Ping',
          },
        ],
      },
      typedoc: {
        package: '@876/demo',
        symbols: [
          { name: 'ping', kind: 'function', signature: 'ping(): void' },
        ],
      },
      cli: {
        bin: 'eight76',
        commands: [{ name: 'ping', description: 'Check connectivity.' }],
      },
      config: {
        schemas: [
          {
            name: 'App',
            properties: [{ key: 'PORT', type: 'number', default: 3000 }],
          },
        ],
      },
      schema: {
        models: [
          {
            name: 'Item',
            fields: [{ name: 'id', type: 'string', required: true }],
          },
        ],
      },
      'job-registry': {
        jobs: [
          {
            name: 'cleanup',
            schedule: '0 * * * *',
            description: 'Clean temp files.',
          },
        ],
      },
      storybook: {
        components: [
          {
            name: 'Button',
            stories: [{ name: 'primary', description: 'Primary button.' }],
          },
        ],
      },
    }

    for (const generator of DOC_GENERATOR_NAMES) {
      const first = buildReferenceFormulaBody(generator, samples[generator])
      const second = buildReferenceFormulaBody(generator, samples[generator])
      expect(first).toBe(second)
      expect(first.length).toBeGreaterThan(0)
      expectValidMarkdoc(first)
    }
  })
})
