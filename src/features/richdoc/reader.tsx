import './reader.css'
import { richDocToStaticHtml, type RichDoc } from '@876/projects/richdoc'

/**
 * Server-safe static reader. Renders the deterministic sanitized HTML from
 * the shared A2 renderer with zero client JavaScript. Live reference
 * resolution layers on via `ReferenceEnhancer` from
 * `local Projects UI/richdoc/references`.
 */
export function RichDocReader({
  value,
  headingOffset,
  headingAnchors,
}: {
  value: RichDoc
  headingOffset?: 0 | 1 | 2
  headingAnchors?: boolean
}) {
  return (
    <div
      className="rd-reader"
      // Static renderer output is sanitized by construction.
      dangerouslySetInnerHTML={{
        __html: richDocToStaticHtml(value, {
          headingOffset,
          headingAnchors,
          focusableScrollers: true,
        }),
      }}
    />
  )
}
