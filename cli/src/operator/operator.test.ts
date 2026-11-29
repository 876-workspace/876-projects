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
          profilesByRole: {},
        },
        resolvedModels: { codex: 'gpt-x' },
      })
    )
    const { lines, run } = harness({ agentConfiguration: { routing } })
    expect(await run('routing', ['show'])).toBe(0)
    expect(routing).toHaveBeenCalledWith('org_1')
    expect(lines).toEqual(['harness order: codex, claude', 'codex: gpt-x'])
  })

  it('prints the SDK result with --json', async () => {
    const data = {
      policy: { harnessOrder: [], modelsByHarness: {}, profilesByRole: {} },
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
    expect(await run('routing', ['set', '--harness-order', 'codex'])).toBe(2)
    expect(updateRouting).not.toHaveBeenCalled()
    expect(lines.join('\n')).toContain('harness order: codex')
  })

  it('maps flags to the SDK input', async () => {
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
      '--profiles-by-role',
      'worker=a,b',
    ])
    expect(code).toBe(0)
    expect(updateRouting).toHaveBeenCalledWith('org_1', {
      harnessOrder: ['codex', 'claude'],
      modelsByHarness: { codex: 'gpt-x' },
      profilesByRole: { worker: ['a', 'b'] },
    })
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
    const create = vi.fn().mockResolvedValue(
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
