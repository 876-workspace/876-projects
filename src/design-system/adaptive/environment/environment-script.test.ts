import { afterEach, describe, expect, it } from 'vitest'

import { environmentScriptSource } from './environment-script'

function runAt(
  width: number,
  options: { coarse?: boolean; cookie?: string } = {}
) {
  Object.defineProperty(window, 'innerWidth', {
    value: width,
    configurable: true,
  })
  window.matchMedia = ((query: string) => ({
    matches: query === '(pointer: coarse)' ? Boolean(options.coarse) : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
  if (options.cookie) document.cookie = options.cookie
  new Function(environmentScriptSource())()
  return document.documentElement
}

describe('environment script', () => {
  afterEach(() => {
    for (const name of ['data-size', 'data-input', 'data-display', 'data-perf'])
      document.documentElement.removeAttribute(name)
    document.cookie = '876_perf=; max-age=0; path=/'
  })

  it('marks a phone before paint and writes the size cookie', () => {
    const root = runAt(390, { coarse: true })
    expect(root.dataset.size).toBe('compact')
    expect(root.dataset.input).toBe('touch')
    expect(root.dataset.display).toBe('browser')
    expect(document.cookie).toContain('876_env_size=compact')
  })

  it('marks a desktop as expanded with a pointer', () => {
    const root = runAt(1440)
    expect(root.dataset.size).toBe('expanded')
    expect(root.dataset.input).toBe('pointer')
    expect(root.dataset.perf).toBe('full')
  })

  it('marks a tablet width as medium', () => {
    expect(runAt(800).dataset.size).toBe('medium')
  })

  it('turns on the lite tier from the Reduce visual effects cookie', () => {
    expect(runAt(390, { cookie: '876_perf=lite; path=/' }).dataset.perf).toBe(
      'lite'
    )
  })

  it('keeps the full tier when Reduce visual effects is Off', () => {
    Object.defineProperty(navigator, 'deviceMemory', {
      value: 2,
      configurable: true,
    })
    try {
      expect(runAt(390).dataset.perf).toBe('lite')
      expect(runAt(390, { cookie: '876_perf=full; path=/' }).dataset.perf).toBe(
        'full'
      )
    } finally {
      Reflect.deleteProperty(navigator, 'deviceMemory')
    }
  })
})
