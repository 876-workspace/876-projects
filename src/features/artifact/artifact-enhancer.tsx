import type { RichDoc } from '@876/projects/richdoc'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useReaderEnhancements } from '../richdoc/use-reader-enhancements.js'

import { ArtifactFrame } from './artifact-frame.js'

export type ArtifactResolution = {
  available: boolean
  title: string
  description: string
  fallbackText: string
}

function ArtifactSlot({
  artifactId,
  version,
  title,
  description,
  resolve,
  embedUrl,
}: {
  artifactId: string
  version: number
  title: string
  description: string
  resolve: (
    artifactId: string,
    version: number
  ) => Promise<ArtifactResolution | null>
  embedUrl: (artifactId: string, version: number) => string
}) {
  const [resolution, setResolution] = useState<ArtifactResolution | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let cancelled = false
    resolve(artifactId, version).then(
      (result) => {
        if (cancelled) return
        if (result) setResolution(result)
        else setFailed(true)
      },
      () => {
        if (!cancelled) setFailed(true)
      }
    )
    return () => {
      cancelled = true
    }
  }, [artifactId, version, resolve])
  if (resolution?.available)
    return (
      <ArtifactFrame
        src={embedUrl(artifactId, version)}
        title={title}
        description={description}
        fallbackText={resolution.fallbackText}
        available
      />
    )
  if (resolution && !resolution.available) return <>{resolution.fallbackText}</>
  if (failed)
    return (
      <p>
        {title ? <strong>{title}</strong> : null}
        {description ? <span> {description}</span> : null}{' '}
        <span>This artifact could not be loaded.</span>{' '}
        <a
          href={embedUrl(artifactId, version)}
          target="_blank"
          rel="noreferrer"
        >
          Open artifact
        </a>
      </p>
    )
  return <>Open artifact</>
}

/**
 * Mounts live artifact embeds over the static reader output. Unavailable or
 * unresolvable pins keep readable text; without a resolver the static
 * fallback stands untouched.
 */
export function ArtifactEnhancer({
  value,
  resolve,
  embedUrl,
  children,
}: {
  value: RichDoc
  resolve?: (
    artifactId: string,
    version: number
  ) => Promise<ArtifactResolution | null>
  embedUrl: (artifactId: string, version: number) => string
  children: React.ReactNode
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const render = useCallback(
    (host: HTMLElement) => {
      const block = value.blocks.find((block) => `rd-${block.id}` === host.id)
      if (block?.type !== 'interactive-html' || !resolve) return null
      return (
        <ArtifactSlot
          key={`${block.data.artifactId}/${block.data.artifactVersion}`}
          artifactId={block.data.artifactId}
          version={block.data.artifactVersion}
          title={block.data.title}
          description={block.data.description ?? ''}
          resolve={resolve}
          embedUrl={embedUrl}
        />
      )
    },
    [value, resolve, embedUrl]
  )
  useReaderEnhancements(
    rootRef,
    resolve ? 'aside.rd-artifact[id]' : ':not(*)',
    render
  )

  return <div ref={rootRef}>{children}</div>
}
