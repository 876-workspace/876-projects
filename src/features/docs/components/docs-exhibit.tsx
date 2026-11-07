'use client'

import { Component, Suspense, type ReactNode } from 'react'

import Exhibit from '@/features/exhibits/renderers/exhibit'
import { BLOCK_VIEWS, isUpgradeable } from '@/features/exhibits/registry'
import '@/features/exhibits/exhibits.css'

export const DIAGRAM_ERROR_TEXT = 'This diagram could not be displayed.'

export function DiagramNotice() {
  return (
    <p role="status" className="text-fg-muted text-small my-3 italic">
      {DIAGRAM_ERROR_TEXT}
    </p>
  )
}

class ExhibitBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? <DiagramNotice /> : this.props.children
  }
}

/** Renders an already-validated exhibit (or block) payload. */
export function DocsExhibit({
  carrier,
  id,
  data,
}: {
  carrier: 'exhibit' | 'block'
  id: string
  data: unknown
}) {
  return (
    <div className="my-4">
      <ExhibitBoundary>
        <Suspense fallback={null}>
          {carrier === 'exhibit' ? (
            <Exhibit data={data as Parameters<typeof Exhibit>[0]['data']} />
          ) : isUpgradeable(id) ? (
            (() => {
              const View = BLOCK_VIEWS[id as keyof typeof BLOCK_VIEWS]
              return <View data={data} />
            })()
          ) : (
            <DiagramNotice />
          )}
        </Suspense>
      </ExhibitBoundary>
    </div>
  )
}
