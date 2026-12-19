'use client'

import * as React from 'react'
import dynamic from 'next/dynamic'
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'

import { useSizeClass } from '../environment/use-size-class'
import { listenForOverlay } from './overlay-registry'
import { isModalPresentation, resolvePresentation } from './presentation'
import { DockedPresentation } from './presentations/docked-presentation'
import type {
  OverlayPresentation,
  OverlayProps,
  PresentationProps,
} from './types'
import { useOverlayHistory } from './use-overlay-history'

// O7: the portal presentations load the first time an overlay opens. The
// docked one stays in the main bundle because it renders in the page flow
// and must be in the server HTML when a page opens with it shown.
const PopoverPresentation = dynamic(() =>
  import('./presentations/popover-presentation').then(
    (module) => module.PopoverPresentation
  )
)
const DialogPresentation = dynamic(() =>
  import('./presentations/dialog-presentation').then(
    (module) => module.DialogPresentation
  )
)
const SheetPresentation = dynamic(() =>
  import('./presentations/sheet-presentation').then(
    (module) => module.SheetPresentation
  )
)
const FullscreenPresentation = dynamic(() =>
  import('./presentations/fullscreen-presentation').then(
    (module) => module.FullscreenPresentation
  )
)

const PRESENTATIONS: Record<
  OverlayPresentation,
  React.ComponentType<PresentationProps>
> = {
  popover: PopoverPresentation,
  dialog: DialogPresentation,
  sheet: SheetPresentation,
  fullscreen: FullscreenPresentation,
  docked: DockedPresentation,
}

/** The in-app path a plain left click on a link would open, or null. */
function sameDocumentHref(event: React.MouseEvent<HTMLElement>): string | null {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return null
  const target = event.target
  if (!(target instanceof Element)) return null
  const anchor = target.closest('a[href]')
  if (!(anchor instanceof HTMLAnchorElement)) return null
  if (
    (anchor.target && anchor.target !== '_self') ||
    anchor.hasAttribute('download')
  )
    return null
  const url = new URL(anchor.href, window.location.href)
  if (url.origin !== window.location.origin) return null
  return `${url.pathname}${url.search}${url.hash}`
}

const NO_ANCHOR: React.RefObject<HTMLElement | null> = { current: null }

/**
 * One overlay for every task (D04). Say what the person is doing with
 * `intent`; the size class picks popover, dialog, sheet, full screen or a
 * docked panel (`OVERLAY_PRESENTATION`). Every presentation keeps the same
 * contract: back closes it first (D11), focus returns to the opener, dialogs
 * stay above the keyboard, and a closed overlay renders nothing.
 */
export function Overlay(props: OverlayProps) {
  const { id, intent, open, onOpenChange, presentationOverride } = props
  const size = useSizeClass()
  const presentation = resolvePresentation(intent, size, presentationOverride)

  // Mount the presentation on first open and keep it, so closing can animate.
  const [opened, setOpened] = React.useState(open)
  if (open && !opened) setOpened(true)

  const close = React.useCallback(() => onOpenChange(false), [onOpenChange])

  // A page action of kind 'overlay' opens this overlay by id.
  const onOpenChangeRef = React.useRef(onOpenChange)
  React.useEffect(() => {
    onOpenChangeRef.current = onOpenChange
  })
  React.useEffect(
    () => listenForOverlay(id, () => onOpenChangeRef.current(true)),
    [id]
  )
  // A docked panel is part of the page, not over it: back leaves the page.
  const { leave } = useOverlayHistory(
    id,
    open && presentation !== 'docked',
    close,
    {
      intent,
      modal: isModalPresentation(presentation),
    }
  )

  // Read from context rather than useRouter(), which throws outside the App
  // Router (unit tests, the dev gallery's own tests). Without a router, links
  // inside overlays navigate natively.
  const router = React.useContext(AppRouterContext)
  const interceptLinks = React.useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      if (!router) return
      const href = sameDocumentHref(event)
      if (href === null) return
      event.preventDefault()
      leave(() => router.push(href))
    },
    [router, leave]
  )

  if (!opened) return null
  const Presentation = PRESENTATIONS[presentation]
  return (
    <Presentation
      {...props}
      presentation={presentation}
      close={close}
      returnFocus={props.anchor ?? NO_ANCHOR}
      interceptLinks={interceptLinks}
    />
  )
}

export {
  isOverlayMounted,
  openOverlay,
  subscribeOverlayRegistry,
} from './overlay-registry'
export {
  OverlayBody,
  OverlayFooter,
  OverlayHeader,
  OverlayMenuItem,
  OverlayMenuSeparator,
  OverlaySkeleton,
  OverlayTrigger,
} from './overlay-parts'
export type {
  OverlayHeaderAction,
  OverlayIntent,
  OverlayPresentation,
  OverlayProps,
  OverlaySubmit,
} from './types'
