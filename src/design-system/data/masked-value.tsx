'use client'

import { useEffect, useRef, useState } from 'react'

import { Button } from '@/design-system/primitives/button'
import { toast } from '@/design-system/overlays/sonner'
import { REVEAL_COPY } from '@/lib/data-protection/copy'

/** D09: a revealed value is shown for at most 60 seconds. */
export const REVEAL_VISIBLE_MS = 60_000

type Props = {
  /** `maskValue` output, rendered as is. */
  masked: string
  /** What the value is, for screen readers ("Jamaica TRN"). */
  label: string
  /**
   * Fetches the full value at click time. Omit when the operator has no
   * grant; the value then never leaves the server.
   */
  reveal?: () => Promise<string | null>
  /** Shown instead of `Show` when there is no `reveal`. */
  onRequestAccess?: () => void
  /** Disables `Show` and `Request access`; the caller says why. */
  disabled?: boolean
  visibleMs?: number
}

/**
 * A Restricted value, masked by default (D07, D09). `Show` asks the server for
 * the value, which hides itself again after 60 seconds. `Copy` copies it
 * without putting it in the toast. The value is held only in this
 * component's state, never in props, a URL or storage.
 */
export function MaskedValue({
  masked,
  label,
  reveal,
  onRequestAccess,
  disabled = false,
  visibleMs = REVEAL_VISIBLE_MS,
}: Props) {
  const [value, setValue] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  function clearTimer() {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }

  useEffect(() => clearTimer, [])

  function hide() {
    clearTimer()
    setValue(null)
  }

  async function show() {
    if (!reveal || pending) return
    setPending(true)
    try {
      const next = await reveal()
      if (next === null) return
      setValue(next)
      clearTimer()
      timer.current = setTimeout(
        () => setValue(null),
        Math.min(visibleMs, REVEAL_VISIBLE_MS)
      )
    } finally {
      setPending(false)
    }
  }

  async function copy() {
    if (value === null) return
    await navigator.clipboard.writeText(value)
    toast(REVEAL_COPY.copied)
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="text-fg-muted font-mono"
          aria-label={value === null ? `${label}, masked` : label}
        >
          {value ?? masked}
        </span>
        {value !== null ? (
          <>
            <Button variant="ghost" size="xs" onClick={hide}>
              {REVEAL_COPY.hide}
            </Button>
            <Button variant="ghost" size="xs" onClick={copy}>
              {REVEAL_COPY.copy}
            </Button>
          </>
        ) : reveal ? (
          <Button
            variant="ghost"
            size="xs"
            onClick={show}
            disabled={pending || disabled}
          >
            {REVEAL_COPY.show}
          </Button>
        ) : onRequestAccess ? (
          <Button
            variant="ghost"
            size="xs"
            onClick={onRequestAccess}
            disabled={disabled}
          >
            {REVEAL_COPY.requestAccess}
          </Button>
        ) : null}
      </div>
      {value !== null ? (
        <p className="text-caption text-fg-muted">{REVEAL_COPY.recorded}</p>
      ) : null}
    </div>
  )
}
