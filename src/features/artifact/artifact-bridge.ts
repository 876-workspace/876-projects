import {
  ARTIFACT_BRIDGE_MAX_RESIZE_PER_SECOND,
  artifactBridgeMessageSchema,
  buildArtifactSandbox,
  type ArtifactExportData,
} from '@876/projects/contracts'

export type ArtifactBridgeEvents = {
  onReady: () => void
  onResize: (height: number) => void
  onExportRequest: (payload: ArtifactExportData) => void
  onViolation: (reason: string) => void
}

export type ArtifactBridge = {
  handleMessage: (event: MessageEvent) => void
  setTheme: (theme: 'light' | 'dark') => void
  isBound: () => boolean
}

export function createArtifactInstanceId(): string {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  const alphabet =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  let suffix = ''
  for (const byte of bytes) suffix += alphabet[byte % 64]
  return `aif_${suffix}`
}

export function artifactIframeSandbox(): string {
  return buildArtifactSandbox()
}

/**
 * Host side of the artifact message bridge. Messages are authorized by
 * exact-window binding plus the per-instance handshake id — never by origin
 * alone, since an opaque origin reports `null`.
 */
export function createArtifactBridge(options: {
  instanceId: string
  targetWindow: () => Window | null
  now?: () => number
  events: ArtifactBridgeEvents
}): ArtifactBridge {
  const now = options.now ?? (() => Date.now())
  let boundWindow: Window | null = null
  const resizeAt: number[] = []

  function violation(reason: string) {
    options.events.onViolation(reason)
  }

  function checkRate(): boolean {
    const at = now()
    while (resizeAt.length > 0 && resizeAt[0]! <= at - 1000) resizeAt.shift()
    if (resizeAt.length >= ARTIFACT_BRIDGE_MAX_RESIZE_PER_SECOND) return false
    resizeAt.push(at)
    return true
  }

  return {
    isBound: () => boundWindow !== null,
    setTheme(theme) {
      if (!boundWindow) return
      boundWindow.postMessage(
        { type: 'host:set-theme', instanceId: options.instanceId, theme },
        '*'
      )
    },
    handleMessage(event: MessageEvent) {
      const parsed = artifactBridgeMessageSchema.safeParse(event.data)
      if (!parsed.success) {
        violation('malformed-message')
        return
      }
      const message = parsed.data
      if (message.instanceId !== options.instanceId) return
      const source = event.source as Window | null
      if (message.type === 'artifact:ready') {
        if (boundWindow !== null) return
        const expected = options.targetWindow()
        if (!expected || source !== expected) {
          violation('wrong-window-ready')
          return
        }
        boundWindow = source
        options.events.onReady()
        return
      }
      if (boundWindow === null || source !== boundWindow) {
        violation('unbound-message')
        return
      }
      if (message.type === 'artifact:resize') {
        if (!checkRate()) {
          violation('resize-rate')
          return
        }
        options.events.onResize(message.height)
        return
      }
      if (message.type === 'artifact:export-data') {
        options.events.onExportRequest(message)
        return
      }
      violation('unexpected-host-message')
    },
  }
}
