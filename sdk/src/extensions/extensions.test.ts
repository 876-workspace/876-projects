import { afterEach, describe, expect, it } from 'vitest'
import { createProjectsClient } from '../client.js'
import {
  assertExtensionModuleKey,
  isExtensionModuleKey,
  registerExtensionResources,
  resetExtensionResourcesForTests,
} from './index.js'

describe('extension module keys', () => {
  it('accepts short lowercase keys and rejects path tricks', () => {
    expect(isExtensionModuleKey('time-tracking')).toBe(true)
    for (const bad of [
      '',
      'a',
      'Upper',
      '1abc',
      'has.dot',
      'has/slash',
      '%2e%2e',
      '../x',
      'a'.repeat(41),
      undefined,
      42,
    ])
      expect(isExtensionModuleKey(bad)).toBe(false)
  })
  it('names the slot in the error', () => {
    expect(() => assertExtensionModuleKey('Bad', 'pages')).toThrow(/pages/)
  })
})

describe('extension SDK resources', () => {
  afterEach(() => resetExtensionResourcesForTests())
  const options = { baseUrl: 'http://localhost:4030', apiKey: 'test' } as never

  it('is empty in Community', () => {
    expect(createProjectsClient(options).extensions).toEqual({})
  })
  it('builds registered resources for each client from its own runtime', () => {
    registerExtensionResources({ widgets: (runtime) => ({ runtime }) })
    const a = createProjectsClient(options).extensions as unknown as Record<
      string,
      { runtime: unknown }
    >
    const b = createProjectsClient(options).extensions as unknown as Record<
      string,
      { runtime: unknown }
    >
    expect(a.widgets?.runtime).toBeDefined()
    expect(a.widgets?.runtime).not.toBe(b.widgets?.runtime)
  })
  it('rejects duplicate and malformed names', () => {
    registerExtensionResources({ widgets: () => ({}) })
    expect(() => registerExtensionResources({ widgets: () => ({}) })).toThrow(
      /already registered/
    )
    expect(() =>
      registerExtensionResources({ 'bad-name': () => ({}) })
    ).toThrow(/must match/)
  })
})
