import { describe, expect, it, vi } from 'vitest'

import {
  artifactIframeSandbox,
  createArtifactBridge,
  createArtifactInstanceId,
} from './artifact-bridge.js'

const INSTANCE = 'aif_testinstance'

function events() {
  return {
    onReady: vi.fn(),
    onResize: vi.fn(),
    onExportRequest: vi.fn(),
    onViolation: vi.fn(),
  }
}

function message(data: unknown, source: unknown) {
  return new MessageEvent('message', { data, source: source as never })
}

describe('artifact bridge', () => {
  it('mints handshake ids in the aif_ namespace', () => {
    expect(createArtifactInstanceId()).toMatch(/^aif_[A-Za-z0-9_-]{12}$/)
  })

  it('pins the iframe sandbox to scripts only', () => {
    expect(artifactIframeSandbox()).toBe('allow-scripts')
  })

  it('binds on ready from the exact iframe window only', () => {
    const hooks = events()
    const iframeWindow = {} as Window
    const bridge = createArtifactBridge({
      instanceId: INSTANCE,
      targetWindow: () => iframeWindow,
      events: hooks,
    })
    bridge.handleMessage(
      message({ type: 'artifact:ready', instanceId: INSTANCE }, {})
    )
    expect(hooks.onReady).not.toHaveBeenCalled()
    expect(hooks.onViolation).toHaveBeenCalledWith('wrong-window-ready')
    bridge.handleMessage(
      message({ type: 'artifact:ready', instanceId: INSTANCE }, iframeWindow)
    )
    expect(hooks.onReady).toHaveBeenCalledTimes(1)
    expect(bridge.isBound()).toBe(true)
  })

  it('refuses to bind before the iframe window exists', () => {
    const hooks = events()
    const bridge = createArtifactBridge({
      instanceId: INSTANCE,
      targetWindow: () => null,
      events: hooks,
    })
    bridge.handleMessage(
      message({ type: 'artifact:ready', instanceId: INSTANCE }, {} as Window)
    )
    expect(bridge.isBound()).toBe(false)
    expect(hooks.onReady).not.toHaveBeenCalled()
    expect(hooks.onViolation).toHaveBeenCalledWith('wrong-window-ready')
  })

  it('ignores other instances and rejects unbound messages', () => {
    const hooks = events()
    const iframeWindow = {} as Window
    const bridge = createArtifactBridge({
      instanceId: INSTANCE,
      targetWindow: () => iframeWindow,
      events: hooks,
    })
    bridge.handleMessage(
      message(
        {
          type: 'artifact:resize',
          instanceId: 'aif_otherinstance',
          height: 10,
        },
        iframeWindow
      )
    )
    expect(hooks.onViolation).not.toHaveBeenCalled()
    bridge.handleMessage(
      message(
        { type: 'artifact:resize', instanceId: INSTANCE, height: 10 },
        iframeWindow
      )
    )
    expect(hooks.onViolation).toHaveBeenCalledWith('unbound-message')
    expect(hooks.onResize).not.toHaveBeenCalled()
  })

  it('rejects malformed shapes and out-of-range values', () => {
    const hooks = events()
    const iframeWindow = {} as Window
    const bridge = createArtifactBridge({
      instanceId: INSTANCE,
      targetWindow: () => iframeWindow,
      events: hooks,
    })
    bridge.handleMessage(
      message({ type: 'artifact:ready', instanceId: INSTANCE }, iframeWindow)
    )
    bridge.handleMessage(
      message(
        { type: 'artifact:resize', instanceId: INSTANCE, height: 99999 },
        iframeWindow
      )
    )
    bridge.handleMessage(
      message({ type: 'projects.api-call', instanceId: INSTANCE }, iframeWindow)
    )
    expect(hooks.onResize).not.toHaveBeenCalled()
    expect(hooks.onViolation).toHaveBeenCalledWith('malformed-message')
    bridge.handleMessage(
      message(
        { type: 'artifact:resize', instanceId: INSTANCE, height: 200 },
        {} as Window
      )
    )
    expect(hooks.onViolation).toHaveBeenCalledWith('unbound-message')
  })

  it('rate-limits resize bursts', () => {
    const hooks = events()
    const iframeWindow = {} as Window
    let at = 1000
    const bridge = createArtifactBridge({
      instanceId: INSTANCE,
      targetWindow: () => iframeWindow,
      now: () => at,
      events: hooks,
    })
    bridge.handleMessage(
      message({ type: 'artifact:ready', instanceId: INSTANCE }, iframeWindow)
    )
    for (let i = 0; i < 10; i++) {
      bridge.handleMessage(
        message(
          { type: 'artifact:resize', instanceId: INSTANCE, height: 100 + i },
          iframeWindow
        )
      )
    }
    expect(hooks.onResize).toHaveBeenCalledTimes(10)
    bridge.handleMessage(
      message(
        { type: 'artifact:resize', instanceId: INSTANCE, height: 111 },
        iframeWindow
      )
    )
    expect(hooks.onResize).toHaveBeenCalledTimes(10)
    expect(hooks.onViolation).toHaveBeenCalledWith('resize-rate')
    at += 1000
    bridge.handleMessage(
      message(
        { type: 'artifact:resize', instanceId: INSTANCE, height: 112 },
        iframeWindow
      )
    )
    expect(hooks.onResize).toHaveBeenCalledTimes(11)
  })

  it('holds export payloads for explicit host action and themes the bound window', () => {
    const hooks = events()
    const posted: unknown[] = []
    const iframeWindow = {
      postMessage: (data: unknown) => posted.push(data),
    } as unknown as Window
    const bridge = createArtifactBridge({
      instanceId: INSTANCE,
      targetWindow: () => iframeWindow,
      events: hooks,
    })
    bridge.setTheme('dark')
    expect(posted).toHaveLength(0)
    bridge.handleMessage(
      message({ type: 'artifact:ready', instanceId: INSTANCE }, iframeWindow)
    )
    bridge.handleMessage(
      message(
        {
          type: 'artifact:export-data',
          instanceId: INSTANCE,
          mediaType: 'text/csv',
          fileName: 'data.csv',
          text: 'a,b',
        },
        iframeWindow
      )
    )
    expect(hooks.onExportRequest).toHaveBeenCalledWith(
      expect.objectContaining({ fileName: 'data.csv' })
    )
    bridge.setTheme('dark')
    expect(posted).toEqual([
      { type: 'host:set-theme', instanceId: INSTANCE, theme: 'dark' },
    ])
  })
})
