'use client'

import { Fragment, type ReactNode } from 'react'
import { useGlossaryContext } from './glossary-context'
import { matchGlossaryTerms } from './glossary-matcher'
import { GlossaryTermChip } from './glossary-term-chip'

function annotateNode(
  node: ReactNode,
  terms: ReturnType<typeof useGlossaryContext>['terms'],
  seen: Set<string>,
  keyPrefix: string
): ReactNode {
  if (typeof node === 'string') {
    const segments = matchGlossaryTerms(node, terms, seen)
    if (segments.length === 1 && segments[0]?.kind === 'text') {
      return node
    }
    return segments.map((segment, index) =>
      segment.kind === 'text' ? (
        <Fragment key={`${keyPrefix}-t-${index}`}>{segment.value}</Fragment>
      ) : (
        <GlossaryTermChip
          key={`${keyPrefix}-g-${index}-${segment.entry.id}`}
          label={segment.value}
          entry={segment.entry}
        />
      )
    )
  }
  if (Array.isArray(node)) {
    return node.map((child, index) => (
      <Fragment key={`${keyPrefix}-a-${index}`}>
        {annotateNode(child, terms, seen, `${keyPrefix}-${index}`)}
      </Fragment>
    ))
  }
  return node
}

/**
 * Annotates plain text children inside a prose block with glossary term chips.
 * Existing React elements (links, code spans, decision chips) are untouched.
 */
export function GlossaryAnnotatedText({ children }: { children: ReactNode }) {
  const { terms } = useGlossaryContext()
  if (terms.length === 0) return <>{children}</>
  const seen = new Set<string>()
  return <>{annotateNode(children, terms, seen, 'gt')}</>
}
