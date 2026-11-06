import {
  isAllowedRichDocUrl,
  type RichDocRichText,
} from '@876/projects/richdoc'
import type { ReactNode } from 'react'

import './exhibits.css'

/** React twin of the static renderer's inline output: same marks, same URL gate. */
export function RichText({ value }: { value: RichDocRichText }): ReactNode {
  return value.map((node, index) => {
    if (node.type === 'mention') {
      return (
        <span key={index} className="rd-mention" data-user-id={node.userId}>
          @{node.label}
        </span>
      )
    }
    const marks = node.marks ?? []
    const has = (type: string) => marks.some((mark) => mark.type === type)
    const lines = node.text.split('\n')
    let out: ReactNode = lines.flatMap((line, i) =>
      i === 0 ? [line] : [<br key={i} />, line]
    )
    if (has('code')) out = <code className="rd-code-inline">{out}</code>
    if (has('strike')) out = <del>{out}</del>
    if (has('italic')) out = <em>{out}</em>
    if (has('bold')) out = <strong>{out}</strong>
    const link = marks.find((mark) => mark.type === 'link')
    if (link?.type === 'link' && isAllowedRichDocUrl(link.href, 'link')) {
      out = (
        <a className="rd-link" href={link.href.trim()} rel="noopener">
          {out}
        </a>
      )
    }
    return <span key={index}>{out}</span>
  })
}

/** Block title shared by the upgraded views. */
export function ExhibitTitle({ value }: { value?: RichDocRichText }) {
  if (!value || value.length === 0) return null
  return (
    <p className="ex-title">
      <RichText value={value} />
    </p>
  )
}

/** Humanised enum values: `blocked-by` -> `Blocked by`. */
export function label(value: string): string {
  const spaced = value.replace(/-/g, ' ')
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/** Status pill. Colour comes from the shared status tokens, never alone: the word is always shown. */
export function StatusTag({
  status,
  tone,
}: {
  status: string
  tone: 'good' | 'bad' | 'warn' | 'info' | 'neutral'
}) {
  return (
    <span className="ex-tag" data-tone={tone} data-status={status}>
      {label(status)}
    </span>
  )
}

export const STATUS_TONE: Record<
  string,
  'good' | 'bad' | 'warn' | 'info' | 'neutral'
> = {
  passed: 'good',
  done: 'good',
  confirmed: 'good',
  accepted: 'good',
  failed: 'bad',
  invalidated: 'bad',
  rejected: 'bad',
  active: 'info',
  proposed: 'info',
  open: 'warn',
  pending: 'neutral',
  upcoming: 'neutral',
  waived: 'neutral',
  skipped: 'neutral',
  superseded: 'neutral',
}
