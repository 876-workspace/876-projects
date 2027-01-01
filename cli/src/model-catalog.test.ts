import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  chooseLaunchModel,
  loadCatalog,
  parseModelKey,
  resolveLaunchModel,
  catalogModelLookupName,
  readKeptModelFamilies,
  resolveModelFamilies,
  type CatalogApi,
  type CatalogModel,
} from './model-catalog.js'

function binding(
  harnessKey: string,
  modelKey: string,
  status = 'active',
  lastSeenAt = 1
) {
  return {
    object: 'projects.ai-harness-model',
    id: `hm_${harnessKey}_${modelKey}`,
    harnessKey,
    modelKey,
    routeKey: null as string | null,
    rawModelIdentifier: modelKey,
    displayName: null,
    status,
    optionDescriptors: [
      {
        type: 'select',
        semanticKey: 'reasoning.effort',
        rawKey: 'effort',
        options: ['low', 'high'],
      },
    ],
    impliedOptions: {},
    sourceKey: null,
    firstSeenAt: null,
    lastSeenAt,
    lastVerifiedAt: null,
    createdAt: 0,
    updatedAt: 0,
  }
}

function fakeApi(data: ReturnType<typeof binding>[]) {
  const harnessModels = vi.fn(async () => ({
    data: { data, has_more: false },
    error: null,
  }))
  const api = {
    organizationId: 'org_1',
    projects: { delivery: { catalog: { harnessModels } } },
  } as unknown as CatalogApi
  return { api, harnessModels }
}

const CODEX = [
  binding('codex', 'gpt-6.1-terra', 'retired'),
  binding('codex', 'gpt-6.2-terra'),
  binding('codex', 'gpt-6-terra'),
  binding('codex', 'gpt-6.2-sol'),
]

describe('model catalog', () => {
  let home: string
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), '876-models-'))
  })
  afterEach(() => rm(home, { recursive: true, force: true }))

  it('parses alias and version from a key', () => {
    expect(parseModelKey('gpt-6.2-sol')).toEqual({
      alias: 'sol',
      version: [6, 2],
    })
    expect(parseModelKey('claude-sonnet-5-5')).toEqual({
      alias: 'sonnet',
      version: [5, 5],
    })
    expect(parseModelKey('gemini').alias).toBeNull()
  })

  it('looks each model family up once per day and does not store failures', async () => {
    const lookup = vi.fn(async (model: string) =>
      model === 'broken' ? undefined : `${model}-family`
    )
    const ask = (now: number) =>
      resolveModelFamilies({
        homeDir: home,
        organizationId: 'org_1',
        models: ['a', 'broken'],
        lookup,
        now,
      })
    expect(await ask(1_000)).toEqual({
      a: { familyKey: 'a-family', failed: false },
      broken: { familyKey: null, failed: true },
    })
    expect(lookup).toHaveBeenCalledTimes(2)
    await ask(2_000)
    // `a` is cached; the failed `broken` lookup is retried.
    expect(lookup).toHaveBeenCalledTimes(3)
    await ask(1_000 + 24 * 60 * 60 * 1000 + 1)
    expect(lookup).toHaveBeenCalledTimes(5)
  })

  it('strips an effort suffix before a catalog lookup', () => {
    expect(catalogModelLookupName('gemini-3.8-flash-high')).toBe(
      'gemini-3.8-flash'
    )
    expect(catalogModelLookupName('gpt-6.2-sol')).toBe('gpt-6.2-sol')
  })

  it('keeps a family answer for 7 days and drops a broken or foreign file', async () => {
    const day = 24 * 60 * 60 * 1000
    const now = 10 * day
    const { mkdir } = await import('node:fs/promises')
    const { dirname } = await import('node:path')
    const path = `${home}/.876/cache/model-families.json`
    await mkdir(dirname(path), { recursive: true })
    await writeFile(
      path,
      JSON.stringify({
        organizationId: 'org_1',
        families: {
          fresh: { familyKey: 'gemini', at: now - day },
          old: { familyKey: 'gpt', at: now - 8 * day },
        },
      })
    )
    expect(
      await readKeptModelFamilies({
        homeDir: home,
        organizationId: 'org_1',
        now,
      })
    ).toEqual({
      families: { fresh: { familyKey: 'gemini', failed: false } },
      problem: null,
    })
    await writeFile(path, '{')
    expect(
      (
        await readKeptModelFamilies({
          homeDir: home,
          organizationId: 'org_1',
          now,
        })
      ).problem
    ).toContain('could not be read')
    await writeFile(
      path,
      JSON.stringify({
        organizationId: 'org_other',
        families: { fresh: { familyKey: 'gemini', at: now } },
      })
    )
    expect(
      (
        await readKeptModelFamilies({
          homeDir: home,
          organizationId: 'org_1',
          now,
        })
      ).problem
    ).toContain('org_other')
  })

  it('resolves an alias to the newest active model', async () => {
    const { api } = fakeApi(CODEX)
    expect(
      await resolveLaunchModel(home, api, { harness: 'codex', model: 'terra' })
    ).toMatchObject({ ok: true, model: 'gpt-6.2-terra' })
  })

  it('points a Claude family alias at the newest version and keeps the older one launchable', async () => {
    const { api } = fakeApi([
      binding('claude', 'claude-sonnet-5-5'),
      binding('claude', 'claude-sonnet-5-6'),
      binding('claude', 'claude-sonnet-5-10'),
      binding('claude', 'claude-opus-5-5'),
    ])
    expect(
      await resolveLaunchModel(home, api, {
        harness: 'claude',
        model: 'sonnet',
      })
    ).toMatchObject({ ok: true, model: 'claude-sonnet-5-10' })
    expect(
      await resolveLaunchModel(home, api, { harness: 'claude', model: 'opus' })
    ).toMatchObject({ ok: true, model: 'claude-opus-5-5' })
    expect(
      await resolveLaunchModel(home, api, {
        harness: 'claude',
        model: 'claude-sonnet-5-5',
      })
    ).toMatchObject({ ok: true, model: 'claude-sonnet-5-5' })
  })

  it('accepts an exact id and a profile alias', async () => {
    const { api } = fakeApi(CODEX)
    expect(
      await resolveLaunchModel(home, api, {
        harness: 'codex',
        model: 'gpt-6.2-sol',
      })
    ).toMatchObject({ ok: true, model: 'gpt-6.2-sol' })
    expect(
      await resolveLaunchModel(home, api, { harness: 'codex', model: 'sol' })
    ).toMatchObject({ ok: true, model: 'gpt-6.2-sol' })
  })

  it('resolves a gateway raw identifier to the catalog model key', async () => {
    const { api } = fakeApi([
      ...CODEX,
      {
        ...binding('codex', 'deepseek-v4.1-flash'),
        routeKey: 'vercel-ai-gateway',
        rawModelIdentifier: 'deepseek/deepseek-v4.1-flash',
      },
    ])
    expect(
      await resolveLaunchModel(home, api, {
        harness: 'codex',
        model: 'deepseek/deepseek-v4.1-flash',
      })
    ).toMatchObject({
      ok: true,
      model: 'deepseek-v4.1-flash',
      note: 'Model deepseek/deepseek-v4.1-flash resolved to deepseek-v4.1-flash.',
    })
  })

  it('passes a retired id through with one warning', async () => {
    const { api } = fakeApi(CODEX)
    const result = await resolveLaunchModel(home, api, {
      harness: 'codex',
      model: 'gpt-6.1-terra',
    })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.model).toBe('gpt-6.1-terra')
  })

  it('passes an unknown model through for a named tool', async () => {
    const { api } = fakeApi(CODEX)
    const result = await resolveLaunchModel(home, api, {
      harness: 'codex',
      model: 'nope',
    })
    expect(result).toMatchObject({ ok: true, model: 'nope' })
  })

  it('gives no warning for a prefixed id the catalog holds', async () => {
    const { api } = fakeApi(CODEX)
    const bound = await resolveLaunchModel(home, api, {
      harness: 'codex',
      model: 'openai/gpt-6.2-sol',
    })
    expect(bound).toEqual({
      ok: true,
      harness: 'codex',
      model: 'openai/gpt-6.2-sol',
    })

    api.projects.delivery.catalog.model = vi.fn(async () => ({
      data: { key: 'glm-5.4' },
    }))
    const unbound = await resolveLaunchModel(home, api, {
      harness: 'codex',
      model: 'zai/glm-5.4',
    })
    expect(unbound).toEqual({
      ok: true,
      harness: 'codex',
      model: 'zai/glm-5.4',
    })
  })

  it('serves a cache hit without a request and refreshes on a miss', async () => {
    const { api, harnessModels } = fakeApi(CODEX)
    await loadCatalog(home, api)
    expect(harnessModels).toHaveBeenCalledTimes(1)
    await resolveLaunchModel(home, api, { harness: 'codex', model: 'sol' })
    expect(harnessModels).toHaveBeenCalledTimes(1)
    await resolveLaunchModel(home, api, { harness: 'codex', model: 'nope' })
    expect(harnessModels).toHaveBeenCalledTimes(2)
  })

  it('refetches after 24 hours', async () => {
    const { api, harnessModels } = fakeApi(CODEX)
    await loadCatalog(home, api, { now: 0 })
    await loadCatalog(home, api, { now: 25 * 60 * 60 * 1000 })
    expect(harnessModels).toHaveBeenCalledTimes(2)
  })

  it('passes through when the catalog is unreachable', async () => {
    const api = {
      organizationId: 'org_1',
      projects: {
        delivery: {
          catalog: {
            harnessModels: async () => {
              throw new Error('offline')
            },
          },
        },
      },
    } as unknown as CatalogApi
    expect(
      await resolveLaunchModel(home, api, { harness: 'codex', model: 'x' })
    ).toMatchObject({ ok: true, model: 'x' })
  })
})

function catalogModel(
  harness: string,
  id: string,
  status: CatalogModel['status'] = 'active',
  alias: string | null = null
): CatalogModel {
  return {
    harness,
    id,
    rawModelIdentifier: id,
    displayName: null,
    alias,
    version: [],
    status,
    efforts: [],
    lastSeenAt: 1,
  }
}

describe('chooseLaunchModel', () => {
  const grok = catalogModel('grok', 'grok-4.7', 'active', 'grok')
  const retired = catalogModel('grok', 'grok-3', 'retired')
  const terra = catalogModel('codex', 'gpt-6.2-terra', 'active', 'terra')
  const claudeTerra = catalogModel('claude', 'claude-terra', 'active', 'terra')

  it('uses the catalog model when the named tool lists it or an alias', () => {
    const result = chooseLaunchModel({
      catalog: [grok],
      tools: [{ harness: 'grok', models: ['grok-4.7'], installed: true }],
      installedTools: ['grok'],
      harness: 'Grok',
      model: 'grok',
    })
    expect(result).toMatchObject({
      ok: true,
      harness: 'grok',
      id: 'grok-4.7',
      omitModelFlag: false,
    })
    expect(result).not.toHaveProperty('warning')
  })

  it('keeps a model only the tool lists, with no warning', () => {
    expect(
      chooseLaunchModel({
        catalog: [],
        tools: [{ harness: 'grok', models: ['grok-local'], installed: true }],
        installedTools: ['grok'],
        harness: 'grok',
        model: 'grok-local',
      })
    ).toEqual({
      ok: true,
      harness: 'grok',
      id: 'grok-local',
      rawModelIdentifier: 'grok-local',
      omitModelFlag: false,
    })
  })

  it('passes a made-up Grok model through with one warning that lists what Grok reports', () => {
    const result = chooseLaunchModel({
      catalog: [grok],
      tools: [{ harness: 'grok', models: ['grok-4.7'], installed: true }],
      installedTools: ['grok'],
      harness: 'grok',
      model: 'grok-does-not-exist',
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.id).toBe('grok-does-not-exist')
    expect(result.warning).toContain('grok-4.7')
    expect(result.warning).toContain('Launching it as typed')
    expect(result.warning).not.toContain('grok-does-not-exist,')
  })

  it('passes a retired catalog model through with one warning', () => {
    const result = chooseLaunchModel({
      catalog: [grok, retired],
      tools: [{ harness: 'grok', models: ['grok-4.7'], installed: true }],
      installedTools: ['grok'],
      harness: 'grok',
      model: 'grok-3',
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.id).toBe('grok-3')
    expect(result.warning).toContain('retired')
    expect(result.warning).toContain('grok-4.7')
  })

  it('omits the model flag and records the tool default', () => {
    expect(
      chooseLaunchModel({
        catalog: [grok],
        tools: [
          {
            harness: 'grok',
            models: ['grok-4.7'],
            defaultModel: 'grok-4.7',
            installed: true,
          },
        ],
        installedTools: ['grok'],
        harness: 'grok',
      })
    ).toMatchObject({ ok: true, id: 'grok-4.7', omitModelFlag: true })
  })

  it('omits the model flag and records nothing when the tool marks no default', () => {
    expect(
      chooseLaunchModel({
        catalog: [grok],
        tools: [{ harness: 'grok', models: ['grok-4.7'], installed: true }],
        installedTools: ['grok'],
        harness: 'grok',
      })
    ).toMatchObject({ ok: true, id: '', omitModelFlag: true })
  })

  it('prefers an installed tool when a catalog model matches several', () => {
    expect(
      chooseLaunchModel({
        catalog: [claudeTerra, terra],
        tools: [],
        installedTools: ['codex'],
        model: 'terra',
      })
    ).toMatchObject({ ok: true, harness: 'codex', id: 'gpt-6.2-terra' })
  })

  it('selects the one installed tool that lists a model the catalog lacks', () => {
    const result = chooseLaunchModel({
      catalog: [],
      tools: [{ harness: 'custom', models: ['only-here'], installed: true }],
      installedTools: ['custom', 'grok'],
      model: 'only-here',
    })
    expect(result).toMatchObject({
      ok: true,
      harness: 'custom',
      id: 'only-here',
    })
    expect(result).not.toHaveProperty('warning')
  })

  it('refuses a model no installed tool lists and names the installed tools', () => {
    const result = chooseLaunchModel({
      catalog: [grok],
      tools: [{ harness: 'grok', models: ['grok-4.7'], installed: true }],
      installedTools: ['grok', 'codex'],
      model: 'missing-everywhere',
    })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error).toContain('missing-everywhere')
    expect(result.error).toContain('--harness')
  })

  it('refuses when more than one installed tool lists the model', () => {
    const result = chooseLaunchModel({
      catalog: [],
      tools: [
        { harness: 'grok', models: ['shared-model'], installed: true },
        { harness: 'codex', models: ['shared-model'], installed: true },
      ],
      installedTools: ['grok', 'codex'],
      model: 'shared-model',
    })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error).toContain('more than one')
  })

  it('refuses an invalid model token', () => {
    expect(
      chooseLaunchModel({
        catalog: [],
        tools: [],
        installedTools: [],
        harness: 'grok',
        model: '--flag',
      }).ok
    ).toBe(false)
  })
})
