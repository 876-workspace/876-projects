'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { ChevronLeft, MoreHorizontalIcon, Plus } from '@/components/ui/icons'
import { EntityLabel } from '@/components/ui/components/entity-label'

import { useResolvedActions, useRunAction } from '../actions/action-commands'
import { ActionMenu } from '../actions/action-menu'
import { usePhoneActions } from '../actions/phone-actions'
import { placeActions } from '../actions/place-actions'
import type { PageAction } from '../actions/types'
import { usePageChrome, type PageChromeDeclaration } from './page-chrome'
import { resolveTopBar, type ResolvedTopBar } from './resolve-top-bar'
import {
  reservesTopBarRow,
  TOP_BAR_CONFIGS,
  type TopBarConfigName,
} from './top-bar-config'
import { useCollapsedTitle } from './use-collapsed-title'

/**
 * The phone's one top bar (D08), laid out like the Claude mobile app: a round
 * back button, a title capsule (title over a small subtitle) and one actions
 * capsule (status │ ⋯ primary). What it shows comes from the route's
 * configuration: `resolveTopBar(pathname)`, refined by the innermost
 * `<PageChrome>`. Compact only; on wider screens it renders nothing visible.
 *
 * It also renders the page column's top reserve, in flow, so the large title
 * starts in the right place from the server's HTML on: under the bar when the
 * bar shows something before scroll, else just under the status bar.
 */
export function PhoneTopBar({
  defaults,
}: {
  /** Overrides the resolver (the gallery's fixtures). */
  defaults?: ResolvedTopBar
}) {
  const pathname = usePathname() ?? '/'
  const resolved = defaults ?? resolveTopBar(pathname)
  const chrome = usePageChrome()
  const name: TopBarConfigName = chrome.config ?? resolved.config
  const config = TOP_BAR_CONFIGS[name]

  const back =
    config.back === 'none' || chrome.back === false
      ? null
      : (chrome.back ?? resolved.back)
  const entry = usePhoneActions()
  const actions = config.actions ? (entry?.actions ?? null) : null
  // A page's own declared status always shows (a record's progress ring);
  // the registry's status follows the configuration.
  const status = chrome.status ?? (config.status ? entry?.status : undefined)

  const barRef = React.useRef<HTMLElement>(null)
  const collapsed = useCollapsedTitle(
    config.title === 'after-scroll',
    barRef,
    pathname
  )
  const title = chrome.title ?? collapsed.text
  const titleVisible =
    config.title === 'after-scroll' && collapsed.collapsed && Boolean(title)

  // A root list has no back button: its actions float over the title row.
  const reserve = !reservesTopBarRow(config) ? 'none' : back ? 'bar' : 'float'

  return (
    <>
      <div
        aria-hidden="true"
        data-slot="topbar-space"
        data-console-ds=""
        data-topbar={name}
        data-reserve={reserve}
        className="ds-topbar-space"
      />
      {config.title === 'none' ? null : (
        <header
          ref={barRef}
          data-slot="topbar"
          data-console-ds=""
          data-topbar={name}
          data-back={back ? 'true' : 'false'}
          className="ds-topbar"
        >
          {back ? <TopBarBackButton back={back} /> : null}
          <div
            data-slot="topbar-title"
            data-visible={titleVisible ? 'true' : 'false'}
            aria-hidden={titleVisible ? undefined : 'true'}
            className="ds-topbar-title"
          >
            {chrome.titleMark && title ? (
              <EntityLabel
                kind={chrome.titleMark.kind}
                name={title}
                imageUrl={chrome.titleMark.imageUrl}
                size="sm"
                className="ds-topbar-title-text"
              />
            ) : (
              <span className="ds-topbar-title-text">{title}</span>
            )}
            {chrome.subtitle && chrome.subtitleMark ? (
              <EntityLabel
                kind={chrome.subtitleMark.kind}
                name={chrome.subtitle}
                imageUrl={chrome.subtitleMark.imageUrl}
                size="xs"
                className="ds-topbar-subtitle"
              />
            ) : chrome.subtitle ? (
              <span className="ds-topbar-subtitle">{chrome.subtitle}</span>
            ) : null}
          </div>
          <TopBarActions actions={actions} status={status} />
        </header>
      )}
    </>
  )
}

function TopBarBackButton({
  back,
}: {
  back: Exclude<PageChromeDeclaration['back'], false | undefined>
}) {
  const icon = <ChevronLeft aria-hidden="true" className="size-5" />
  if ('href' in back)
    return (
      <Link
        href={back.href}
        aria-label={`Back to ${back.label}`}
        data-slot="topbar-back"
        className="ds-topbar-back"
      >
        {icon}
      </Link>
    )
  return (
    <button
      type="button"
      aria-label={`Back to ${back.label}`}
      data-slot="topbar-back"
      onClick={back.onClick}
      className="ds-topbar-back"
    >
      {icon}
    </button>
  )
}

/** The actions capsule: status │ ⋯ primary. A lone button is a circle. */
function TopBarActions({
  actions,
  status,
}: {
  actions: readonly PageAction[] | null
  status: React.ReactNode
}) {
  const capsuleRef = React.useRef<HTMLDivElement>(null)
  const resolved = useResolvedActions(actions ?? [])
  const run = useRunAction()
  const { primary, overflow } = placeActions(resolved, 'compact')

  let primaryButton: React.ReactNode = null
  if (primary) {
    const icon = primary.icon ? (
      React.cloneElement(primary.icon, {
        className: 'size-5',
        'aria-hidden': true,
      })
    ) : (
      <Plus className="size-5" aria-hidden="true" />
    )
    primaryButton =
      primary.kind === 'link' && !primary.disabled ? (
        <Link
          href={primary.href}
          aria-label={primary.label}
          data-action-id={primary.id}
          className="ds-topbar-button"
        >
          {icon}
        </Link>
      ) : (
        <button
          type="button"
          aria-label={primary.label}
          title={primary.disabledReason}
          disabled={primary.disabled}
          data-action-id={primary.id}
          onClick={() => run(primary)}
          className="ds-topbar-button"
        >
          {icon}
        </button>
      )
  }
  const menu =
    overflow.length > 0 ? (
      <ActionMenu
        id="page.actions"
        actions={overflow}
        anchor={capsuleRef}
        triggerClassName="ds-topbar-button"
      >
        <MoreHorizontalIcon className="size-5" />
      </ActionMenu>
    ) : null

  const buttons = [menu, primaryButton].filter(Boolean).length
  if (!status && buttons === 0) return null
  return (
    <div
      ref={capsuleRef}
      data-slot="topbar-actions"
      data-single={!status && buttons === 1 ? 'true' : 'false'}
      className="ds-topbar-capsule ds-topbar-actions"
    >
      {status ? (
        <span data-slot="topbar-status" className="ds-topbar-status">
          {status}
        </span>
      ) : null}
      {status && buttons > 0 ? (
        <span aria-hidden="true" className="ds-topbar-divider" />
      ) : null}
      {menu}
      {primaryButton}
    </div>
  )
}
