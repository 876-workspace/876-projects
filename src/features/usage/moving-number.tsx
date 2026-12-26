'use client'

import { useEffect, useRef, useState } from 'react'

const DURATION_MS = 300

/**
 * Shows a number, and moves to its next value when that changes. It is there at
 * once on the first render and for people who prefer reduced motion.
 */
export function MovingNumber({
  value,
  format,
}: {
  value: number
  format: (value: number) => string
}) {
  const [shown, setShown] = useState(value)
  const current = useRef(value)
  useEffect(() => {
    const from = current.current
    if (from === value) return
    const still =
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const progress = still ? 1 : Math.min(1, (now - start) / DURATION_MS)
      const next = progress === 1 ? value : from + (value - from) * progress
      current.current = next
      setShown(next)
      if (progress < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [value])
  return format(shown)
}
