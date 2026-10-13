'use client'

import { isAllowedRichDocUrl } from '@876/projects/richdoc'
import { useState } from 'react'

const inputClass =
  'border-input bg-background w-full rounded-md border px-2 py-1.5 text-sm'
const primaryClass =
  'bg-primary text-primary-foreground rounded-md px-3 py-1.5 text-sm font-medium'
const quietClass = 'rounded-md border px-3 py-1.5 text-sm'

function DialogShell({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="bg-background w-full max-w-md space-y-3 rounded-lg border p-4 shadow-lg">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">{title}</h2>
          <button
            type="button"
            aria-label="Close dialog"
            className="rounded-md border px-2 py-1 text-xs"
            onClick={onClose}
          >
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function LinkDialog({
  initial,
  onApply,
  onRemove,
  onClose,
}: {
  initial: string
  onApply: (href: string) => void
  onRemove: () => void
  onClose: () => void
}) {
  const [href, setHref] = useState(initial)
  const [invalid, setInvalid] = useState(false)
  return (
    <DialogShell title="Edit link" onClose={onClose}>
      <div className="space-y-1">
        <label htmlFor="rd-link-href" className="text-xs font-medium">
          Link URL
        </label>
        <input
          id="rd-link-href"
          type="url"
          inputMode="url"
          className={inputClass}
          value={href}
          aria-invalid={invalid}
          onChange={(event) => {
            setHref(event.target.value)
            setInvalid(false)
          }}
        />
        {invalid ? (
          <p role="alert" className="text-destructive text-xs">
            That URL is not allowed here.
          </p>
        ) : null}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          className={primaryClass}
          onClick={() => {
            if (!isAllowedRichDocUrl(href.trim(), 'link')) {
              setInvalid(true)
              return
            }
            onApply(href.trim())
          }}
        >
          Apply
        </button>
        {initial ? (
          <button type="button" className={quietClass} onClick={onRemove}>
            Remove link
          </button>
        ) : null}
      </div>
    </DialogShell>
  )
}

export function ImageDialog({
  onInsert,
  onClose,
}: {
  onInsert: (attrs: { src: string; alt: string }) => void
  onClose: () => void
}) {
  const [src, setSrc] = useState('')
  const [alt, setAlt] = useState('')
  const [invalid, setInvalid] = useState(false)
  return (
    <DialogShell title="Insert image" onClose={onClose}>
      <div className="space-y-1">
        <label htmlFor="rd-image-src" className="text-xs font-medium">
          Image URL
        </label>
        <input
          id="rd-image-src"
          type="url"
          inputMode="url"
          className={inputClass}
          value={src}
          aria-invalid={invalid}
          onChange={(event) => {
            setSrc(event.target.value)
            setInvalid(false)
          }}
        />
        {invalid ? (
          <p role="alert" className="text-destructive text-xs">
            That image URL is not allowed here.
          </p>
        ) : null}
      </div>
      <div className="space-y-1">
        <label htmlFor="rd-image-alt" className="text-xs font-medium">
          Alt text *
        </label>
        <input
          id="rd-image-alt"
          type="text"
          className={inputClass}
          value={alt}
          onChange={(event) => setAlt(event.target.value)}
        />
      </div>
      <p className="text-muted-foreground text-xs">
        File uploads are not available in Plans yet; reference an image URL.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          className={primaryClass}
          disabled={alt.trim() === ''}
          onClick={() => {
            if (!isAllowedRichDocUrl(src.trim(), 'media')) {
              setInvalid(true)
              return
            }
            onInsert({ src: src.trim(), alt: alt.trim() })
          }}
        >
          Insert
        </button>
      </div>
    </DialogShell>
  )
}

const TARGET_TYPES = [
  { value: 'issue', label: 'Issue' },
  { value: 'milestone', label: 'Milestone' },
  { value: 'run', label: 'Run' },
  { value: 'software-entity', label: 'Software entity' },
] as const

export interface ManualReference {
  targetType: string
  targetId: string
  title: string
  summary?: string
}

export function ManualReferenceDialog({
  title,
  initial,
  allowedTargets,
  onApply,
  onClose,
}: {
  title: string
  initial?: ManualReference
  allowedTargets?: readonly string[]
  onApply: (reference: ManualReference) => void
  onClose: () => void
}) {
  const options = allowedTargets
    ? TARGET_TYPES.filter((option) => allowedTargets.includes(option.value))
    : TARGET_TYPES
  const [targetType, setTargetType] = useState(
    initial?.targetType &&
      (!allowedTargets || allowedTargets.includes(initial.targetType))
      ? initial.targetType
      : (options[0]?.value ?? 'issue')
  )
  const [targetId, setTargetId] = useState(initial?.targetId ?? '')
  const [label, setLabel] = useState(initial?.title ?? '')
  const [summary, setSummary] = useState(initial?.summary ?? '')
  const valid = targetId.trim() !== '' && label.trim() !== ''
  return (
    <DialogShell title={title} onClose={onClose}>
      <div className="space-y-1">
        <label htmlFor="rd-ref-type" className="text-xs font-medium">
          Target type
        </label>
        <select
          id="rd-ref-type"
          className={inputClass}
          value={targetType}
          onChange={(event) => setTargetType(event.target.value)}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor="rd-ref-id" className="text-xs font-medium">
          Target ID *
        </label>
        <input
          id="rd-ref-id"
          type="text"
          className={inputClass}
          value={targetId}
          placeholder="iss_123"
          onChange={(event) => setTargetId(event.target.value)}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="rd-ref-title" className="text-xs font-medium">
          Fallback title *
        </label>
        <input
          id="rd-ref-title"
          type="text"
          className={inputClass}
          value={label}
          placeholder="Readable title shown when the target is unavailable"
          onChange={(event) => setLabel(event.target.value)}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="rd-ref-summary" className="text-xs font-medium">
          Fallback summary
        </label>
        <input
          id="rd-ref-summary"
          type="text"
          className={inputClass}
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
        />
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          className={primaryClass}
          disabled={!valid}
          onClick={() =>
            onApply({
              targetType,
              targetId: targetId.trim(),
              title: label.trim(),
              ...(summary.trim() ? { summary: summary.trim() } : {}),
            })
          }
        >
          Apply
        </button>
      </div>
    </DialogShell>
  )
}
