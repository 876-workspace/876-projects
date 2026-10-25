import { describe, expect, it } from 'vitest'
import { resolveObserverCapabilities } from '../runtime.capabilities.js'
import { nativeHarnessKey } from '../runtime.identity.js'

describe('server capability baseline', () => {
  it('leaves unknown versions unsupported regardless of caller declarations', () => {
    expect(
      resolveObserverCapabilities('codex-cli', '999.0', [
        { kind: 'tool.started', source: 'otlp', expected: true },
      ])
    ).toEqual([])
  })
  it('does not let under-declared classes erase canonical expectations', () => {
    expect(
      resolveObserverCapabilities('codex-cli', '0.162.1', []).map((c) => c.kind)
    ).toContain('tool.started')
  })
  it('cannot widen supported classes', () => {
    expect(
      resolveObserverCapabilities('codex-cli', '0.162.1', [
        { kind: 'invented.event', source: 'hook', expected: true },
      ]).map((c) => c.kind)
    ).not.toContain('invented.event')
  })
  it('normalizes native aliases without collapsing distinct harnesses', () => {
    expect(nativeHarnessKey('codex')).toBe('codex-cli')
    expect(nativeHarnessKey('claude-code')).toBe('claude-code')
    expect(nativeHarnessKey('muse')).toBe('muse-code')
  })
})
