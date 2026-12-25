'use client'

import * as React from 'react'

import type { EntityKind } from '@/components/ui/components/entity-label'

import { createChromeSlot } from './chrome-slot'
import type { TopBarBack, TopBarConfigName } from './top-bar-config'

/** A back that closes by state rather than by a link (a held selection). */
export type TopBarBackAction = { label: string; onClick: () => void }

/** What one page or layout says about the phone top bar. */
export type PageChromeDeclaration = {
  config?: TopBarConfigName
  title?: string
  /**
   * The title names an app, user or organization: the top bar draws that
   * entity's mark before it (the logo or avatar, else the initials).
   */
  titleMark?: { kind: EntityKind; imageUrl?: string | null }
  subtitle?: string
  /** The subtitle names an app, user or organization; see `titleMark`. */
  subtitleMark?: { kind: EntityKind; imageUrl?: string | null }
  /** `false`: no back on this screen, whatever the configuration says. */
  back?: TopBarBack | TopBarBackAction | false
  status?: React.ReactNode
}

function sameBack(
  a: PageChromeDeclaration['back'],
  b: PageChromeDeclaration['back']
): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return (
    a.label === b.label &&
    ('href' in a ? a.href : a.onClick) === ('href' in b ? b.href : b.onClick)
  )
}

const slot = createChromeSlot<PageChromeDeclaration>(
  'PageChrome',
  (a, b) =>
    a.config === b.config &&
    a.title === b.title &&
    a.titleMark?.kind === b.titleMark?.kind &&
    a.titleMark?.imageUrl === b.titleMark?.imageUrl &&
    a.subtitle === b.subtitle &&
    a.subtitleMark?.kind === b.subtitleMark?.kind &&
    a.subtitleMark?.imageUrl === b.subtitleMark?.imageUrl &&
    a.status === b.status &&
    sameBack(a.back, b.back)
)

/** Mounted once around the shell; `PhoneTopBar` reads it. */
export const PageChromeProvider = slot.Provider

/**
 * Every declaration merged, outermost first, so the innermost layout or page
 * wins field by field: a record tab's own back beats the record's.
 */
export function usePageChrome(): PageChromeDeclaration {
  const declarations = slot.useDeclarations()
  return React.useMemo(() => {
    const merged: PageChromeDeclaration = {}
    for (const declaration of declarations) {
      for (const [key, value] of Object.entries(declaration)) {
        if (value !== undefined) Object.assign(merged, { [key]: value })
      }
    }
    return merged
  }, [declarations])
}

function useDeclareChrome(
  declaration: PageChromeDeclaration,
  slotName: string
) {
  const anchor = React.useRef<HTMLSpanElement>(null)
  slot.useDeclare(declaration, anchor)
  return <span ref={anchor} hidden aria-hidden="true" data-slot={slotName} />
}

/**
 * The one way a page declares its phone top bar (D08):
 * `<PageChrome config="record" title={name} subtitle={org} back={{ href, label }} />`.
 * It renders nothing visible; the innermost declaration wins. Routes that
 * declare nothing get `resolveTopBar(pathname)`.
 */
export function PageChrome({
  config,
  title,
  titleMark,
  subtitle,
  subtitleMark,
  back,
  status,
}: PageChromeDeclaration) {
  return useDeclareChrome(
    { config, title, titleMark, subtitle, subtitleMark, back, status },
    'page-chrome'
  )
}

/**
 * A page's back target. On compact the top bar draws the one back button, so
 * this renders no control of its own; it only declares where back goes. On
 * wider screens Console shows no back control here (Phases 7–8 replace it).
 */
export function PageBack({
  href,
  label,
}: {
  href: string
  label: string
  className?: string
}) {
  return useDeclareChrome({ back: { href, label } }, 'page-back')
}

/** `PageBack` for a record that closes by state rather than by a link. */
export function PageBackButton({
  label,
  onClick,
  disabled,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
}) {
  return useDeclareChrome(
    { back: disabled ? undefined : { label, onClick } },
    'page-back'
  )
}
