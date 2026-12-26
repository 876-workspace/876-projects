'use client'

import { useEffect } from 'react'

import { markTiming } from './browser-timing'

/** Placed in the signed-in frame: reports when the frame could first be seen. */
export function FrameTiming() {
  useEffect(() => markTiming('frame-visible'), [])
  return null
}
