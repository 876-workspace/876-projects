import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  loadCatalog,
  parseModelKey,
  resolveLaunchModel,
  resolveModelFamilies,
  type CatalogApi,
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
    expect(await ask(1_000)).toEqual({ a: 'a-family', broken: null })
    expect(lookup).toHaveBeenCalledTimes(2)
    await ask(2_000)
    // `a` is cached; the failed `broken` lookup is retried.
    expect(lookup).toHaveBeenCalledTimes(3)
    await ask(1_000 + 24 * 60 * 60 * 1000 + 1)
    expect(lookup).toHaveBeenCalledTimes(5)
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

  it('rejects a retired id and lists the valid models', async () => {
    const { api } = fakeApi(CODEX)
    const result = await resolveLaunchModel(home, api, {
      harness: 'codex',
      model: 'gpt-6.1-terra',
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error).toContain('is retired')
      expect(result.error).toContain('gpt-6.2-terra')
      expect(result.error).not.toContain('gpt-6.1-terra,')
    }
  })

  it('rejects an unknown model', async () => {
    const { api } = fakeApi(CODEX)
    const result = await resolveLaunchModel(home, api, {
      harness: 'codex',
      model: 'nope',
    })
    expect(result).toMatchObject({ ok: false })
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
    ).toEqual({ ok: true, model: 'x' })
  })
})
