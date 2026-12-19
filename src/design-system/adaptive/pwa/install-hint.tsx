'use client'

import { useState, useSyncExternalStore } from 'react'

import { ArrowUpFromLine } from '@/components/ui/icons'
import { Button } from '@/design-system/primitives/button'

import { useDisplayMode } from '../environment/use-environment'
import { useIsCompact } from '../environment/use-size-class'
import {
  installPrompt,
  promptInstall,
  subscribeToInstallPrompt,
} from './install-prompt'

export const INSTALL_VISITS_KEY = '876_install_visits'
export const INSTALL_DISMISSED_KEY = '876_install_dismissed'
const VISIT_SESSION_KEY = '876_install_visit_counted'
export const INSTALL_DISMISS_MS = 30 * 24 * 60 * 60 * 1000

/** iPhone or iPad Safari, which installs through Share, not a prompt. */
export function isIosSafari(userAgent: string): boolean {
  const ios =
    /iPhone|iPad|iPod/.test(userAgent) ||
    (/Macintosh/.test(userAgent) && /Mobile/.test(userAgent))
  return (
    ios && /Safari/.test(userAgent) && !/CriOS|FxiOS|EdgiOS/.test(userAgent)
  )
}

function storage(kind: 'local' | 'session'): Storage | null {
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage
  } catch {
    return null
  }
}

/** Counts this visit once per browser session and returns the total. */
export function countVisit(): number {
  const local = storage('local')
  const session = storage('session')
  const visits = Number(local?.getItem(INSTALL_VISITS_KEY) ?? '0') || 0
  if (session?.getItem(VISIT_SESSION_KEY)) return visits
  session?.setItem(VISIT_SESSION_KEY, '1')
  local?.setItem(INSTALL_VISITS_KEY, String(visits + 1))
  return visits + 1
}

export function dismissedRecently(now: number): boolean {
  const at = Number(storage('local')?.getItem(INSTALL_DISMISSED_KEY) ?? '')
  return Number.isFinite(at) && at > 0 && now - at < INSTALL_DISMISS_MS
}

type Eligibility = { eligible: boolean; ios: boolean }

const SERVER_ELIGIBILITY: Eligibility = { eligible: false, ios: false }
let eligibility: Eligibility | null = null

/** Counts the visit and reads storage once per page load. */
function readEligibility(): Eligibility {
  eligibility ??= {
    eligible: countVisit() >= 2 && !dismissedRecently(Date.now()),
    ios: isIosSafari(navigator.userAgent),
  }
  return eligibility
}

/** Forgets the cached read, so tests can start from fresh storage. */
export function resetInstallHint() {
  eligibility = null
}

function subscribeNever() {
  return () => {}
}

/**
 * The install card at the end of Home: phones only, in a browser tab only,
 * from the second visit, and not again for 30 days after Not now. Chromium
 * opens its own install dialog; iOS Safari shows the Share steps.
 */
export function InstallHint() {
  const compact = useIsCompact()
  const display = useDisplayMode()
  const prompt = useSyncExternalStore(
    subscribeToInstallPrompt,
    installPrompt,
    () => null
  )
  const { eligible, ios } = useSyncExternalStore(
    subscribeNever,
    readEligibility,
    () => SERVER_ELIGIBILITY
  )
  const [hidden, setHidden] = useState(false)

  if (!compact || display === 'standalone' || !eligible || hidden) return null
  if (!ios && !prompt) return null

  const dismiss = () => {
    storage('local')?.setItem(INSTALL_DISMISSED_KEY, String(Date.now()))
    setHidden(true)
  }

  return (
    <InstallHintCard
      platform={ios ? 'ios' : 'android'}
      onInstall={() => {
        void promptInstall().then((outcome) => {
          if (outcome === 'accepted') setHidden(true)
        })
      }}
      onDismiss={dismiss}
    />
  )
}

/** The card itself: Install for Chromium, the Share steps for iOS Safari. */
export function InstallHintCard({
  platform,
  onInstall,
  onDismiss,
}: {
  platform: 'ios' | 'android'
  onInstall?: () => void
  onDismiss: () => void
}) {
  const ios = platform === 'ios'
  return (
    <section
      data-slot="install-hint"
      data-platform={platform}
      aria-labelledby={`install-hint-title-${platform}`}
      className="ds-card flex flex-col gap-3 p-(--console-card-pad)"
    >
      <h2
        id={`install-hint-title-${platform}`}
        className="text-body font-semibold"
      >
        Add Projects to your Home Screen
      </h2>
      {ios ? (
        <p className="text-small text-fg-muted">
          Tap Share{' '}
          <ArrowUpFromLine
            aria-label="Share"
            className="inline size-4 align-text-bottom"
          />
          , then Add to Home Screen.
        </p>
      ) : (
        <p className="text-small text-fg-muted">
          Open Projects from your Home Screen like an app, full screen.
        </p>
      )}
      <div className="flex gap-2">
        {ios ? null : <Button onClick={onInstall}>Install</Button>}
        <Button variant="ghost" onClick={onDismiss}>
          Not now
        </Button>
      </div>
    </section>
  )
}
