import { describe, expect, it, vi } from 'vitest'

import type { DelegationApi } from '../daemon/delegations.js'
import { runCli } from '../cli.js'
import type { HostEnvironment } from '../env.js'
import {
  commandOperator,
  guardDeployRollback,
  isOperatorGroup,
} from './index.js'
import { parseTargetDate } from './projects.js'
import { commandCatalog } from './catalog.js'

const ok = <T>(data: T) => ({ data, error: null })
const fail = (message: string) => ({ data: null, error: { message } })

function harness(projects: Record<string, unknown>) {
  const lines: string[] = []
  const api = {
    organizationId: 'org_1',
    projects,
    launch: {},
  } as unknown as DelegationApi
  const run = (group: string, args: string[]) =>
    commandOperator(
      { homeDir: '/nonexistent' } as HostEnvironment,
      { log: (line) => lines.push(line) },
      group,
      args,
      api
    )
  return { lines, run }
}

describe('operator groups', () => {
  it('recognizes only the operator families', () => {
    expect(isOperatorGroup('routing')).toBe(true)
    expect(isOperatorGroup('catalog')).toBe(true)
    expect(isOperatorGroup('access')).toBe(false)
    expect(isOperatorGroup('deploy')).toBe(false)
  })

  it.each(['routing', 'policy', 'repos', 'projects', 'labels', 'catalog'])(
    '%s prints usage and exits 2 for an unknown subcommand',
    async (group) => {
      const { lines, run } = harness({})
      expect(await run(group, ['nope'])).toBe(2)
      expect(lines.join('\n')).toContain(`eight76 ${group}`)
    }
  )

  it('reports a missing login', async () => {
    const lines: string[] = []
    const code = await commandOperator(
      { homeDir: '/nonexistent-home' } as HostEnvironment,
      { log: (line) => lines.push(line) },
      'routing',
      ['show']
    )
    expect(code).toBe(1)
    expect(lines).toEqual(['not logged in to 876 Projects'])
  })
})

describe('routing', () => {
  it('shows the policy and resolved models', async () => {
    const routing = vi.fn().mockResolvedValue(
      ok({
        policy: {
          harnessOrder: ['codex', 'claude'],
          modelsByHarness: {},
          routesByRole: {},
        },
        resolvedModels: { codex: 'gpt-x' },
      })
    )
    const { lines, run } = harness({ agentConfiguration: { routing } })
    expect(await run('routing', ['show'])).toBe(0)
    expect(routing).toHaveBeenCalledWith('org_1')
    expect(lines).toEqual(['harness order: codex, claude', 'codex: gpt-x'])
  })

  it('prints routes by role when configured', async () => {
    const routing = vi.fn().mockResolvedValue(
      ok({
        policy: {
          harnessOrder: ['codex'],
          modelsByHarness: {},
          routesByRole: {
            implementer: [
              { model: 'gpt-6.2-sol', effort: 'medium', harness: 'codex' },
            ],
          },
        },
        resolvedModels: { codex: 'gpt-6.2-sol' },
      })
    )
    const { lines, run } = harness({ agentConfiguration: { routing } })
    expect(await run('routing', ['show'])).toBe(0)
    expect(lines).toContain(
      'routes by role: {"implementer":[{"model":"gpt-6.2-sol","effort":"medium","harness":"codex"}]}'
    )
  })

  it('prints the SDK result with --json', async () => {
    const data = {
      policy: { harnessOrder: [], modelsByHarness: {}, routesByRole: {} },
      resolvedModels: {},
    }
    const { lines, run } = harness({
      agentConfiguration: { routing: vi.fn().mockResolvedValue(ok(data)) },
    })
    await run('routing', ['show', '--json'])
    expect(JSON.parse(lines.join('\n'))).toEqual(data)
  })

  it('refuses to set without --yes and exits 2', async () => {
    const updateRouting = vi.fn()
    const { lines, run } = harness({ agentConfiguration: { updateRouting } })
    expect(
      await run('routing', [
        'set',
        '--harness-order',
        'codex',
        '--route',
        'implementer=gpt-6.2-sol:medium@codex',
      ])
    ).toBe(2)
    expect(updateRouting).not.toHaveBeenCalled()
    expect(lines.join('\n')).toContain('harness order: codex')
    expect(lines.join('\n')).toContain('routes by role:')
  })

  it('maps repeatable --route flags to routesByRole in preference order', async () => {
    const updateRouting = vi
      .fn()
      .mockResolvedValue(ok({ harnessOrder: ['codex', 'claude'] }))
    const { run } = harness({ agentConfiguration: { updateRouting } })
    const code = await run('routing', [
      'set',
      '--yes',
      '--harness-order',
      'codex,claude',
      '--models-by-harness',
      'codex=gpt-x',
      '--route',
      'worker=gpt-6.2-sol:medium@codex',
      '--route',
      'worker=claude-sonnet-5-5:high',
      '--route',
      'worker=gemini-4-neon@agy',
      '--route',
      'reviewer=claude-sonnet-5-5',
    ])
    expect(code).toBe(0)
    expect(updateRouting).toHaveBeenCalledWith('org_1', {
      harnessOrder: ['codex', 'claude'],
      modelsByHarness: { codex: 'gpt-x' },
      routesByRole: {
        worker: [
          { model: 'gpt-6.2-sol', effort: 'medium', harness: 'codex' },
          { model: 'claude-sonnet-5-5', effort: 'high' },
          { model: 'gemini-4-neon', harness: 'agy' },
        ],
        reviewer: [{ model: 'claude-sonnet-5-5' }],
      },
    })
  })

  it('rejects malformed --route values with exit 2', async () => {
    const { lines, run } = harness({
      agentConfiguration: { updateRouting: vi.fn() },
    })
    expect(
      await run('routing', ['set', '--yes', '--route', 'worker=:high'])
    ).toBe(2)
    expect(lines[0]).toContain('--route')
  })

  it('rejects malformed pairs with exit 2', async () => {
    const { lines, run } = harness({
      agentConfiguration: { updateRouting: vi.fn() },
    })
    expect(
      await run('routing', ['set', '--yes', '--models-by-harness', 'codex'])
    ).toBe(2)
    expect(lines[0]).toContain('key=value')
  })
})

describe('policy', () => {
  const policy = {
    projectId: 'prj_1',
    trackingMode: 'standard',
    planPolicy: 'on-demand',
    nativeTaskSync: false,
    reportPolicy: 'delegated-only',
    executionRules: [],
  }

  it('shows one summary line', async () => {
    const retrieve = vi.fn().mockResolvedValue(ok(policy))
    const { lines, run } = harness({ delivery: { policy: { retrieve } } })
    expect(await run('policy', ['show', 'CONSOLE'])).toBe(0)
    expect(retrieve).toHaveBeenCalledWith('org_1', 'CONSOLE')
    expect(lines[0]).toContain('prj_1 [standard]')
  })

  it('requires --yes and the project', async () => {
    const update = vi.fn()
    const { lines, run } = harness({ delivery: { policy: { update } } })
    expect(
      await run('policy', ['set', 'CONSOLE', '--tracking-mode', 'strict'])
    ).toBe(2)
    expect(update).not.toHaveBeenCalled()
    expect(lines.join('\n')).toContain('trackingMode → "strict"')
    expect(
      await run('policy', ['set', '--yes', '--tracking-mode', 'strict'])
    ).toBe(2)
  })

  it('maps flags to the SDK input', async () => {
    const update = vi.fn().mockResolvedValue(ok(policy))
    const { run } = harness({ delivery: { policy: { update } } })
    const code = await run('policy', [
      'set',
      'CONSOLE',
      '--yes',
      '--tracking-mode',
      'strict',
      '--native-task-sync',
      'true',
      '--verification-reuse',
      'never',
      '--execution-rules',
      '[]',
    ])
    expect(code).toBe(0)
    expect(update).toHaveBeenCalledWith('org_1', 'CONSOLE', {
      trackingMode: 'strict',
      nativeTaskSync: true,
      verificationReuse: 'never',
      executionRules: [],
    })
  })

  it('rejects values outside the enum and empty changes', async () => {
    const update = vi.fn()
    const { lines, run } = harness({ delivery: { policy: { update } } })
    expect(
      await run('policy', ['set', 'P', '--yes', '--tracking-mode', 'wild'])
    ).toBe(2)
    expect(lines[0]).toContain('light, standard, strict')
    expect(await run('policy', ['set', 'P', '--yes'])).toBe(2)
    expect(update).not.toHaveBeenCalled()
  })
})

describe('repos', () => {
  const repo = {
    id: 'repo_1',
    name: 'web',
    url: 'https://x.test/web',
    defaultBranch: 'main',
  }

  it('adds a repository', async () => {
    const create = vi.fn().mockResolvedValue(ok(repo))
    const { lines, run } = harness({ delivery: { repositories: { create } } })
    const code = await run('repos', [
      'add',
      '--name',
      'web',
      '--provider-key',
      'github',
      '--default-branch',
      'main',
    ])
    expect(code).toBe(0)
    expect(create).toHaveBeenCalledWith('org_1', {
      name: 'web',
      providerKey: 'github',
      defaultBranch: 'main',
    })
    expect(lines[0]).toContain('repo_1 web')
  })

  it('requires --name to add', async () => {
    const { run } = harness({ delivery: { repositories: { create: vi.fn() } } })
    expect(await run('repos', ['add'])).toBe(2)
  })

  it('refuses to set without --yes', async () => {
    const update = vi.fn()
    const { lines, run } = harness({ delivery: { repositories: { update } } })
    expect(await run('repos', ['set', 'repo_1', '--url', 'null'])).toBe(2)
    expect(update).not.toHaveBeenCalled()
    expect(lines.join('\n')).toContain('url → cleared')
  })

  it('maps flags and null to the SDK input', async () => {
    const update = vi.fn().mockResolvedValue(ok(repo))
    const { run } = harness({ delivery: { repositories: { update } } })
    expect(
      await run('repos', [
        'set',
        'repo_1',
        '--yes',
        '--name',
        'api',
        '--url',
        'null',
      ])
    ).toBe(0)
    expect(update).toHaveBeenCalledWith('org_1', 'repo_1', {
      name: 'api',
      url: null,
    })
  })
})

describe('projects and labels', () => {
  it('creates a project with mapped input', async () => {
    const create = vi
      .fn()
      .mockResolvedValue(
        ok({ id: 'prj_1', key: 'WEB', name: 'Web', status: 'planned' })
      )
    const { lines, run } = harness({ projects: { create } })
    const code = await run('projects', [
      'create',
      '--name',
      'Web',
      '--key',
      'WEB',
      '--status',
      'planned',
      '--target-date',
      '2030-01-01',
      '--default-work-item-type-id',
      'null',
    ])
    expect(code).toBe(0)
    expect(create).toHaveBeenCalledWith('org_1', {
      name: 'Web',
      key: 'WEB',
      status: 'planned',
      targetDate: Date.parse('2030-01-01') / 1000,
      defaultWorkItemTypeId: null,
    })
    expect(lines).toEqual(['WEB Web [planned]'])
  })

  it('forwards the signed-in operator userId when creating a project', async () => {
    const create = vi
      .fn()
      .mockResolvedValue(
        ok({ id: 'prj_2', key: 'INV', name: 'Inventory', status: 'planned' })
      )
    const lines: string[] = []
    const api = {
      organizationId: 'org_1',
      userId: 'usr_operator_1',
      projects: { projects: { create } },
      launch: {},
    } as unknown as DelegationApi
    const code = await commandOperator(
      { homeDir: '/nonexistent' } as HostEnvironment,
      { log: (line) => lines.push(line) },
      'projects',
      ['create', '--name', 'Inventory'],
      api
    )
    expect(code).toBe(0)
    expect(create).toHaveBeenCalledWith(
      'org_1',
      { name: 'Inventory' },
      { actorUserId: 'usr_operator_1' }
    )
  })

  it('rejects a bad status and date', async () => {
    const create = vi.fn()
    const { run } = harness({ projects: { create } })
    expect(
      await run('projects', ['create', '--name', 'W', '--status', 'x'])
    ).toBe(2)
    expect(
      await run('projects', ['create', '--name', 'W', '--target-date', 'soon'])
    ).toBe(2)
    expect(create).not.toHaveBeenCalled()
    expect(parseTargetDate('1700000000')).toBe(1700000000)
  })

  it('creates a label with mapped input', async () => {
    const create = vi.fn().mockResolvedValue(ok({ id: 'lbl_1', name: 'bug' }))
    const { lines, run } = harness({ labels: { create } })
    const code = await run('labels', [
      'create',
      '--name',
      'bug',
      '--color',
      '#f00',
      '--is-group',
      'false',
      '--parent-id',
      'lbl_0',
    ])
    expect(code).toBe(0)
    expect(create).toHaveBeenCalledWith('org_1', {
      name: 'bug',
      color: '#f00',
      parentId: 'lbl_0',
      isGroup: false,
    })
    expect(lines).toEqual(['lbl_1 bug'])
  })

  it('prints SDK errors and exits 1', async () => {
    const { lines, run } = harness({
      labels: { create: vi.fn().mockResolvedValue(fail('duplicate')) },
    })
    expect(await run('labels', ['create', '--name', 'bug'])).toBe(1)
    expect(lines).toEqual(['duplicate'])
  })
})

describe('catalog', () => {
  const page = {
    data: [{ key: 'm1', name: 'Model One' }],
    total_count: 1,
    has_more: false,
  }

  it('lists models with mapped filters', async () => {
    const models = vi.fn().mockResolvedValue(ok(page))
    const { lines, run } = harness({ delivery: { catalog: { models } } })
    const code = await run('catalog', [
      'models',
      '--provider',
      'acme',
      '--reasoning',
      'true',
      '--limit',
      '5',
      '--starting-after',
      'm0',
    ])
    expect(code).toBe(0)
    expect(models).toHaveBeenCalledWith('org_1', {
      provider: 'acme',
      startingAfter: 'm0',
      supportsReasoning: true,
      limit: 5,
    })
    expect(lines).toEqual(['Models: 1 entry (1 total)', '- m1 — Model One'])
  })

  it('lists harnesses and gets single entries', async () => {
    const harnesses = vi.fn().mockResolvedValue(ok(page))
    const model = vi.fn().mockResolvedValue(ok({ key: 'm1' }))
    const harness_ = vi.fn().mockResolvedValue(ok({ key: 'h1' }))
    const { lines, run } = harness({
      delivery: { catalog: { harnesses, model, harness: harness_ } },
    })
    expect(
      await run('catalog', [
        'harnesses',
        '--kind',
        'cli',
        '--capability',
        'mcp',
      ])
    ).toBe(0)
    expect(harnesses).toHaveBeenCalledWith('org_1', {
      kind: 'cli',
      capability: 'mcp',
    })
    expect(await run('catalog', ['model', 'm1'])).toBe(0)
    expect(model).toHaveBeenCalledWith('org_1', 'm1')
    expect(await run('catalog', ['harness', 'h1'])).toBe(0)
    expect(harness_).toHaveBeenCalledWith('org_1', 'h1')
    expect(lines.at(-1)).toContain('"h1"')
  })

  it('resolves runtime options and attribution', async () => {
    const runtimeOptions = vi.fn().mockResolvedValue(ok({ levels: [] }))
    const resolve = vi.fn().mockResolvedValue(ok({ provider: 'acme' }))
    const { run } = harness({
      delivery: { catalog: { runtimeOptions, resolve } },
    })
    expect(
      await run('catalog', [
        'runtime-options',
        '--harness',
        'h',
        '--model',
        'm',
        '--route',
        'r',
      ])
    ).toBe(0)
    expect(runtimeOptions).toHaveBeenCalledWith('org_1', {
      harness: 'h',
      model: 'm',
      route: 'r',
    })
    expect(await run('catalog', ['runtime-options', '--harness', 'h'])).toBe(2)
    expect(await run('catalog', ['attribution', '--model-key', 'm'])).toBe(0)
    expect(resolve).toHaveBeenCalledWith('org_1', {
      harnessKey: null,
      modelKey: 'm',
      routeKey: null,
    })
  })

  it('rejects a bad limit and reasoning value', async () => {
    const { run } = harness({ delivery: { catalog: { models: vi.fn() } } })
    expect(await run('catalog', ['models', '--limit', '0'])).toBe(2)
    expect(await run('catalog', ['models', '--reasoning', 'maybe'])).toBe(2)
  })

  it('searches models with parsed args, repeatable capabilities, and renders table columns', async () => {
    const search = vi.fn().mockResolvedValue(
      ok({
        object: 'list',
        data: [
          {
            model: {
              object: 'projects.ai-model',
              id: 'aimod_1',
              key: 'claude-sonnet-5-5',
              name: 'Claude Sonnet 5.5',
              providerKey: 'anthropic',
              iconKey: null,
              aliases: [],
              familyKey: 'claude-sonnet',
              familyName: 'Claude Sonnet',
              developerOrgKey: 'anthropic',
              developerName: 'Anthropic',
              lifecycle: 'active',
              createdAt: 1788400000,
              updatedAt: 1788400000,
            },
            familyPath: [
              { key: 'claude', name: 'Claude' },
              { key: 'claude-sonnet', name: 'Claude Sonnet' },
            ],
            efforts: ['low', 'medium', 'high'],
            matchedOn: 'key',
            usage30d: 14,
            installed: true,
            deprecated: false,
          },
        ],
        has_more: false,
        next_cursor: null,
        effort: 'high',
      })
    )
    const { lines, run } = harness({ delivery: { catalog: { search } } })
    const code = await run('catalog', [
      'search',
      'sonnet',
      'high',
      '--developer',
      'anthropic',
      '--family',
      'claude',
      '--capability',
      'tools',
      '--capability',
      'reasoning',
      '--harness',
      'claude-code',
      '--limit',
      '10',
    ])
    expect(code).toBe(0)
    expect(search).toHaveBeenCalledWith('org_1', {
      q: 'sonnet high',
      developer: 'anthropic',
      family: 'claude',
      capabilities: ['tools', 'reasoning'],
      harness: 'claude-code',
      limit: 10,
    })
    expect(lines[0]).toBe('Effort: high')
    expect(lines[1]).toContain('Model')
    expect(lines[1]).toContain('Developer')
    expect(lines[1]).toContain('Family')
    expect(lines[1]).toContain('Efforts')
    expect(lines[1]).toContain('Used 30d')
    expect(lines[1]).toContain('Installed')
    expect(lines[2]).toContain('claude-sonnet-5-5')
    expect(lines[2]).toContain('Anthropic')
    expect(lines[2]).toContain('Claude Sonnet')
    expect(lines[2]).toContain('low, medium, high')
    expect(lines[2]).toContain('14')
    expect(lines[2]).toContain('yes')
  })

  it('rejects invalid search capability and limit above 50', async () => {
    const search = vi.fn()
    const { run } = harness({ delivery: { catalog: { search } } })
    expect(
      await run('catalog', ['search', 'sonnet', '--capability', 'coding'])
    ).toBe(2)
    expect(await run('catalog', ['search', 'sonnet', '--limit', '51'])).toBe(2)
    expect(search).not.toHaveBeenCalled()
  })

  it('renders families as an indented tree and shows single family detail', async () => {
    const families = vi.fn().mockResolvedValue(
      ok({
        object: 'list',
        data: [
          {
            key: 'claude',
            name: 'Claude',
            developerOrgKey: 'anthropic',
            parentKey: null,
            modelCount: 0,
            childCount: 2,
          },
          {
            key: 'claude-opus',
            name: 'Claude Opus',
            developerOrgKey: 'anthropic',
            parentKey: 'claude',
            modelCount: 3,
            childCount: 0,
          },
          {
            key: 'claude-sonnet',
            name: 'Claude Sonnet',
            developerOrgKey: 'anthropic',
            parentKey: 'claude',
            modelCount: 4,
            childCount: 0,
          },
        ],
        has_more: false,
        total_count: 3,
        url: '/ai-catalog/families',
      })
    )
    const family = vi.fn().mockResolvedValue(
      ok({
        object: 'projects.ai-model-family-detail',
        family: {
          key: 'claude-sonnet',
          name: 'Claude Sonnet',
          developerOrgKey: 'anthropic',
          parentKey: 'claude',
          modelCount: 1,
          childCount: 0,
        },
        path: [{ key: 'claude', name: 'Claude' }],
        children: [],
        models: [],
      })
    )
    const { lines, run } = harness({
      delivery: { catalog: { families, family } },
    })

    expect(await run('catalog', ['families', '--developer', 'anthropic'])).toBe(
      0
    )
    expect(families).toHaveBeenCalledWith('org_1', { developer: 'anthropic' })
    expect(lines).toEqual([
      'claude — Claude (0 models)',
      '  claude-opus — Claude Opus (3 models)',
      '  claude-sonnet — Claude Sonnet (4 models)',
    ])

    lines.length = 0
    expect(await run('catalog', ['family', 'claude-sonnet'])).toBe(0)
    expect(family).toHaveBeenCalledWith('org_1', 'claude-sonnet')
    expect(lines[0]).toContain('claude-sonnet')
    expect(lines[1]).toBe('Path: Claude / Claude Sonnet')
  })

  it('lists developers as a table', async () => {
    const developers = vi.fn().mockResolvedValue(
      ok({
        object: 'list',
        data: [
          {
            key: 'anthropic',
            name: 'Anthropic',
            logoKey: 'organizations/anthropic',
            modelCount: 8,
            familyCount: 4,
          },
        ],
        has_more: false,
        total_count: 1,
        url: '/ai-catalog/developers',
      })
    )
    const { lines, run } = harness({ delivery: { catalog: { developers } } })
    expect(await run('catalog', ['developers'])).toBe(0)
    expect(developers).toHaveBeenCalledWith('org_1')
    expect(lines[0]).toContain('Developer')
    expect(lines[1]).toContain('anthropic')
    expect(lines[1]).toContain('Anthropic')
  })

  it('fails catalog sync with the required message when internal key is absent', async () => {
    const lines: string[] = []
    const code = await commandCatalog(['sync'], {
      homeDir: '/nonexistent',
      out: { log: (line) => lines.push(line) },
      env: {},
    })
    expect(code).toBe(1)
    expect(lines).toEqual([
      'catalog sync needs the internal key (PROJECTS_INTERNAL_KEY)',
    ])
  })

  it('calls GET /internal/ai-catalog/sync when PROJECTS_INTERNAL_KEY is set', async () => {
    const lines: string[] = []
    const fetchMock = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              object: 'service-token',
              accessToken: 'tok_platform',
              tokenType: 'Bearer',
              expiresIn: 300,
              expiresAt: Math.floor(Date.now() / 1000) + 300,
              audience: 'projects',
              scopes: ['projects.platform.manage'],
              organizationId: null,
            },
            error: null,
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            object: 'ai_catalog_sync',
            runs: [
              { source: 'models-dev', status: 'succeeded' },
              { source: 'openrouter', status: 'succeeded' },
            ],
            reconciliation: {
              examined: 4,
              resolved: 2,
              executionsUpdated: 5,
            },
          }),
          { status: 200 }
        )
      )

    const code = await commandCatalog(['sync'], {
      homeDir: '/nonexistent',
      out: { log: (line) => lines.push(line) },
      env: {
        PROJECTS_INTERNAL_KEY: '876_sk_test_internal_key',
        PROJECTS_API_URL: 'http://projects.test',
      },
      fetch: fetchMock,
    })

    expect(code).toBe(0)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://projects.test/internal/ai-catalog/sync'
    )
    expect(lines[0]).toContain('models-dev=succeeded')
    expect(lines[0]).toContain('openrouter=succeeded')
    expect(lines[1]).toContain('resolved 2')
  })
})

describe('deploy rollback guard', () => {
  const lines: string[] = []
  const out = { log: (line: string) => lines.push(line) }
  const rollback = ['rollback', 'web', '--env', 'production', '--reason', 'bad']

  it('exits 2 and describes the change without --yes', () => {
    expect(guardDeployRollback(rollback, out)).toBe(2)
    expect(lines.join('\n')).toContain('production rolls back')
  })

  it('proceeds with --yes and leaves incomplete arguments to the command', () => {
    expect(guardDeployRollback([...rollback, '--yes'], out)).toBeNull()
    expect(guardDeployRollback(['rollback', 'web'], out)).toBeNull()
  })

  it('is wired into eight76 deploy rollback', async () => {
    const seen: string[] = []
    const code = await runCli(
      ['deploy', ...rollback],
      { homeDir: '/nonexistent' } as HostEnvironment,
      {
        log: (line) => seen.push(line),
      }
    )
    expect(code).toBe(2)
    expect(seen.join('\n')).toContain('Run it again with --yes')
  })
})
