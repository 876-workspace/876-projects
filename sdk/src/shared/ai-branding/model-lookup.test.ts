import { describe, expect, it } from 'vitest'
import { findCatalogModel } from './model-lookup.js'

const model = (
  key: string,
  developerOrgKey: string,
  aliases: string[] = []
) => ({ key, developerOrgKey, aliases })

const catalog = [
  model('glm-5.4', 'zhipuai'),
  model('deepseek-v4.1-flash', 'deepseek'),
  model('claude-sonnet-5-6', 'anthropic'),
  model('qwen4-max', 'alibaba'),
  model('qwen4-max-thinking', 'alibaba'),
  model('foo-1', 'acme'),
  model('globex-foo-1', 'globex'),
]

const keyOf = (id: string) => findCatalogModel(id, catalog)?.key ?? null

describe('findCatalogModel', () => {
  it.each([
    ['zai/glm-5.4', 'glm-5.4'],
    ['z-ai/glm-5.4', 'glm-5.4'],
    ['zai-org/GLM-5.4', 'glm-5.4'],
    ['deepseek/deepseek-v4.1-flash', 'deepseek-v4.1-flash'],
    ['openrouter/anthropic/claude-sonnet-5.6', 'claude-sonnet-5-6'],
  ])('finds %s', (reported, key) => {
    expect(keyOf(reported)).toBe(key)
  })

  it('takes a variant to the plain model only when the catalog lacks it', () => {
    expect(keyOf('qwen/qwen4-max:thinking')).toBe('qwen4-max-thinking')
    expect(keyOf('qwen/qwen4-max:free')).toBe('qwen4-max')
    expect(keyOf('zai/glm-5.4:tee')).toBe('glm-5.4')
  })

  it('answers for two models with one base name only when the vendor picks one', () => {
    expect(keyOf('globex/foo-1')).toBe('globex-foo-1')
    expect(keyOf('acme/foo-1')).toBe('foo-1')
    expect(keyOf('somehost/foo-1')).toBeNull()
  })

  it('leaves an unknown model or another developer unmatched', () => {
    expect(keyOf('acme/mystery-9')).toBeNull()
    expect(keyOf('deepseek/glm-5.4')).toBeNull()
  })
})
