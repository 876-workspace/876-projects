'use client'

import Link from 'next/link'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import {
  glossaryTermAnchorId,
  type GlossaryTermEntry,
} from './glossary-matcher'
import { useGlossaryContext } from './glossary-context'

export type GlossaryTermChipProps = {
  label: string
  entry: GlossaryTermEntry
}

/**
 * Highlights a glossary term inline and opens its definition on hover, focus,
 * or tap without navigating away from the document.
 */
export function GlossaryTermChip({ label, entry }: GlossaryTermChipProps) {
  const { projectId, glossaryHref } = useGlossaryContext()
  const [open, setOpen] = useState(false)
  const [pinned, setPinned] = useState(false)
  const wrapperRef = useRef<HTMLSpanElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const suppressFocusOpenRef = useRef(false)
  const popoverId = useId()

  useEffect(() => {
    if (!open) return
    function handleOutside(event: PointerEvent | MouseEvent) {
      if (
        wrapperRef.current &&
        event.target instanceof Node &&
        !wrapperRef.current.contains(event.target)
      ) {
        setOpen(false)
        setPinned(false)
      }
    }
    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape') return
      setOpen(false)
      setPinned(false)
    }
    document.addEventListener('pointerdown', handleOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('pointerdown', handleOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [open])

  function handleMouseEnter() {
    setOpen(true)
  }

  function handleMouseLeave() {
    if (!pinned) setOpen(false)
  }

  function handleClick() {
    if (pinned) {
      setPinned(false)
      setOpen(false)
    } else {
      setPinned(true)
      setOpen(true)
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !open) return
    event.preventDefault()
    setOpen(false)
    setPinned(false)
    suppressFocusOpenRef.current = true
    buttonRef.current?.focus()
  }

  function handleButtonFocus() {
    if (suppressFocusOpenRef.current) {
      suppressFocusOpenRef.current = false
      return
    }
    setOpen(true)
  }

  function handleBlur(event: React.FocusEvent<HTMLSpanElement>) {
    if (
      wrapperRef.current &&
      event.relatedTarget instanceof Node &&
      wrapperRef.current.contains(event.relatedTarget)
    ) {
      return
    }
    setOpen(false)
    setPinned(false)
  }

  const safeGlossaryHref =
    glossaryHref &&
    glossaryHref.startsWith('/') &&
    !glossaryHref.startsWith('//')
      ? glossaryHref
      : null
  const baseHref =
    safeGlossaryHref ??
    (entry.projectId && projectId
      ? `/projects/${encodeURIComponent(projectId)}/glossary`
      : '/glossary')
  const termHref = `${baseHref}#${glossaryTermAnchorId(entry.term, entry.context)}`

  return (
    <span
      ref={wrapperRef}
      className="relative inline-block"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onKeyDown={handleKeyDown}
      onBlur={handleBlur}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onFocus={handleButtonFocus}
        onClick={handleClick}
        className="text-fg focus-visible:outline-info inline cursor-help border-0 bg-transparent p-0 font-inherit underline decoration-dotted decoration-1 underline-offset-4 hover:decoration-solid focus-visible:outline-2"
      >
        {label}
      </button>
      {open ? (
        <span
          id={popoverId}
          role="dialog"
          aria-label={`Glossary term: ${entry.term}`}
          className="border-line bg-surface text-fg shadow-pop rounded-tile absolute top-full left-0 z-50 mt-1.5 block w-72 max-w-[calc(100vw-2rem)] border p-3 text-left text-xs leading-5 font-normal not-italic"
        >
          <span className="flex flex-wrap items-baseline justify-between gap-1.5">
            <strong className="text-fg text-xs font-semibold">
              {entry.term}
            </strong>
            {entry.context ? (
              <span className="border-line bg-muted text-fg-muted rounded px-1.5 py-0.5 text-[11px]">
                {entry.context}
              </span>
            ) : null}
          </span>
          <span className="text-fg-muted mt-1.5 block whitespace-normal">
            {entry.definition}
          </span>
          {entry.avoid.length > 0 ? (
            <span className="text-fg-muted mt-2 block text-[11px]">
              <span className="text-fg font-medium">Avoid:</span>{' '}
              {entry.avoid.join(', ')}
            </span>
          ) : null}
          <span className="mt-2 flex flex-wrap items-center justify-between gap-2 pt-1.5">
            {entry.sourcePath ? (
              <span className="text-fg-muted truncate font-mono text-[11px]">
                {entry.sourcePath}
              </span>
            ) : (
              <span className="text-fg-muted text-[11px]">
                {entry.projectId ? 'Project glossary' : 'Shared glossary'}
              </span>
            )}
            <Link
              href={termHref}
              className="text-info shrink-0 text-[11px] font-medium underline underline-offset-2"
            >
              Glossary
            </Link>
          </span>
        </span>
      ) : null}
    </span>
  )
}
