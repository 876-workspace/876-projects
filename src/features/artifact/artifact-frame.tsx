import { useEffect, useMemo, useRef, useState } from 'react'

import {
  ARTIFACT_BRIDGE_MAX_RESIZE_HEIGHT,
  buildArtifactSandbox,
} from '@876/projects/contracts'

import {
  createArtifactBridge,
  createArtifactInstanceId,
} from './artifact-bridge.js'

const DEFAULT_HEIGHT = 480
const MAX_VIOLATIONS = 5

export type ArtifactFrameProps = {
  /** Same-origin embed URL (the E3 BFF proxy); never a Storage signed URL. */
  src: string
  title: string
  description?: string
  /** Stored static fallback; renders when unavailable and with scripts off. */
  fallbackText: string
  available: boolean
  theme?: 'light' | 'dark'
  instanceId?: string
  onViolation?: (reason: string) => void
}

function download(filename: string, mediaType: string, text: string) {
  const blob = new Blob([text], { type: mediaType })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

/**
 * Sandboxed interactive-artifact embed. The iframe receives exactly
 * `allow-scripts` (opaque origin, no forms/popups/downloads/navigation);
 * all host contact flows through the validated message bridge, and
 * exported content downloads only after an explicit user action — it is
 * never executed in the parent.
 */
export function ArtifactFrame(props: ArtifactFrameProps) {
  const instanceId = useMemo(
    () => props.instanceId ?? createArtifactInstanceId(),
    [props.instanceId]
  )
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const [height, setHeight] = useState(DEFAULT_HEIGHT)
  const [ready, setReady] = useState(false)
  const [stopped, setStopped] = useState(false)
  const [pendingExport, setPendingExport] = useState<{
    fileName: string
    mediaType: string
    text: string
  } | null>(null)
  const violationRef = useRef(props.onViolation)
  const violationsRef = useRef(0)
  const bridgeRef = useRef<ReturnType<typeof createArtifactBridge> | null>(null)
  const theme = props.theme ?? 'light'

  useEffect(() => {
    violationRef.current = props.onViolation
  }, [props.onViolation])

  useEffect(() => {
    if (!props.available || stopped) return
    const bridge = createArtifactBridge({
      instanceId,
      targetWindow: () => iframeRef.current?.contentWindow ?? null,
      events: {
        onReady: () => setReady(true),
        onResize: (next) =>
          setHeight(
            Math.min(Math.max(0, next), ARTIFACT_BRIDGE_MAX_RESIZE_HEIGHT)
          ),
        onExportRequest: (payload) =>
          setPendingExport({
            fileName: payload.fileName,
            mediaType: payload.mediaType,
            text: payload.text,
          }),
        onViolation: (reason) => {
          violationRef.current?.(reason)
          violationsRef.current += 1
          if (violationsRef.current >= MAX_VIOLATIONS) setStopped(true)
        },
      },
    })
    bridgeRef.current = bridge
    const listener = (event: MessageEvent) => bridge.handleMessage(event)
    window.addEventListener('message', listener)
    return () => {
      window.removeEventListener('message', listener)
      bridgeRef.current = null
    }
  }, [instanceId, props.available, stopped])

  useEffect(() => {
    if (!props.available || stopped || !ready) return
    bridgeRef.current?.setTheme(theme)
  }, [instanceId, props.available, stopped, ready, theme])

  if (!props.available || stopped) {
    return (
      <figure
        aria-label={`Artifact: ${props.title}`}
        className="rd-artifact-fallback"
      >
        <figcaption>
          <strong>{props.title}</strong>
          {props.description ? <span>{props.description}</span> : null}
          {!props.available ? (
            <span>This version is unavailable. </span>
          ) : (
            <span>
              The artifact was stopped after repeated policy violations.{' '}
            </span>
          )}
        </figcaption>
        <p>{props.fallbackText}</p>
        {stopped && props.available ? (
          <button
            type="button"
            onClick={() => {
              violationsRef.current = 0
              setStopped(false)
            }}
          >
            Reload artifact
          </button>
        ) : null}
        <noscript>
          <p>{props.fallbackText}</p>
        </noscript>
      </figure>
    )
  }

  return (
    <figure aria-label={`Artifact: ${props.title}`} className="rd-artifact">
      <iframe
        ref={iframeRef}
        src={props.src}
        title={props.title}
        sandbox={buildArtifactSandbox()}
        referrerPolicy="no-referrer"
        style={{ width: '100%', height: `${height}px`, border: 0 }}
      />
      <figcaption>
        <strong>{props.title}</strong>
        {props.description ? <span>{props.description}</span> : null}
      </figcaption>
      <details>
        <summary>Static fallback</summary>
        <p>{props.fallbackText}</p>
      </details>
      <noscript>
        <p>{props.fallbackText}</p>
      </noscript>
      <div>
        <button type="button" onClick={() => setStopped(true)}>
          Stop artifact
        </button>
        {pendingExport ? (
          <button
            type="button"
            onClick={() =>
              download(
                pendingExport.fileName,
                pendingExport.mediaType,
                pendingExport.text
              )
            }
          >
            Download {pendingExport.fileName}
          </button>
        ) : null}
      </div>
    </figure>
  )
}
