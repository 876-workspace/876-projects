'use client'

import { useEffect } from 'react'

import { captureInstallPrompt } from './install-prompt'

/** Mounted in the root layout; keeps Chromium's install prompt for Home. */
export function InstallPromptCapture() {
  useEffect(() => captureInstallPrompt(), [])
  return null
}
