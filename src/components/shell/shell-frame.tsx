'use client'

import {
  createContext,
  use,
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react'
import type { NavGroupDefinition } from '@876/projects/shared/core/access/index'
import { DEFAULT_INTERACTION_PREFERENCES } from '@876/projects/preferences'

import type { OrgSwitcherOrg } from '@/components/ui/components/org-switcher'
import {
  CompactOnly,
  RegularOnly,
} from '@/design-system/adaptive/environment/size-class-gate'
import { InteractionPreferencesProvider } from '@/features/projects/shortcuts/interaction-preferences'
import { ProjectsShortcutsHost } from '@/features/projects/shortcuts/shortcuts-host'
import { GlobalTimer } from '@/features/time/components/global-timer'
import { UsageControl } from '@/features/usage/usage-control'
import { usageRingVisible } from '@/features/usage/usage-visibility'
import { relatedRowsHref } from '@/lib/views/related-rows-href'
import type { ShellFrameData } from '@/types/shell-frame'
import type { UsageViewer } from '@/types/usage'

import { PersonalThemeBridge } from './personal-theme-bridge.js'
import { PhoneShell } from './phone-shell.js'
import { ShellChromeProvider, type ShellChrome } from './shell-chrome.js'
import { Sidebar } from './sidebar.js'

/*
 * The parts of the shell that show the frame's optional values. They render at
 * once without them and fill in when the one request answers, so nothing in the
 * frame waits for it.
 */

const ShellFrameContext = createContext<ShellFrameData | null>(null)

export function ShellFrameProvider({
  frame,
  viewerKey,
  children,
}: {
  frame: Promise<ShellFrameData>
  viewerKey: string
  children: ReactNode
}) {
  const [settled, setSettled] = useState<ShellFrameData | null>(null)
  useEffect(() => {
    let current = true
    // The last answer stays on screen while a refreshed one is on its way.
    void frame.then((value) => {
      if (current) setSettled(value)
    })
    return () => {
      current = false
    }
  }, [frame])
  return (
    // Another organization's or person's values are never shown.
    <ShellFrameContext
      value={settled?.viewerKey === viewerKey ? settled : null}
    >
      {children}
    </ShellFrameContext>
  )
}

function useNavigation(base: NavGroupDefinition[]): NavGroupDefinition[] {
  const frame = use(ShellFrameContext)
  return frame ? [...base, ...frame.customNavigation] : base
}

function withIdentity(
  org: OrgSwitcherOrg,
  frame: ShellFrameData | null
): OrgSwitcherOrg {
  return frame?.identity
    ? {
        ...org,
        name: frame.identity.name,
        workspaceIcon: frame.identity.icon,
      }
    : org
}

export function searchNavigationOf(
  navigation: readonly NavGroupDefinition[],
  triageCount: number | null,
  triageTeams: ReadonlyArray<{ id: string; name: string }>
): Array<{ title: string; href: string }> {
  const base = navigation.flatMap((group) =>
    group.entries.map(({ title, href }) => ({ title, href }))
  )
  return [
    ...base,
    ...(triageCount !== null && !base.some((i) => i.href === '/triage')
      ? [{ title: 'Triage', href: '/triage' }]
      : []),
    ...(triageTeams.length > 1
      ? triageTeams.map((team) => ({
          title: `Switch Team: ${team.name}`,
          href: relatedRowsHref('/triage', 'team', team.id),
        }))
      : []),
  ]
}

export function FrameShellChrome({
  value,
  children,
}: {
  value: Omit<ShellChrome, 'notificationCount' | 'triageCount'>
  children: ReactNode
}) {
  const frame = use(ShellFrameContext)
  return (
    <ShellChromeProvider
      value={{
        ...value,
        currentOrg: withIdentity(value.currentOrg, frame),
        notificationCount: frame?.notificationCount ?? 0,
        triageCount: frame?.triageCount ?? null,
      }}
    >
      {children}
    </ShellChromeProvider>
  )
}

export function FrameSidebar({
  navigation,
  currentOrg,
  ...props
}: Omit<ComponentProps<typeof Sidebar>, 'triageCount' | 'searchNavigation'>) {
  const frame = use(ShellFrameContext)
  const entries = useNavigation(navigation)
  const triageCount = frame?.triageCount ?? null
  return (
    <Sidebar
      {...props}
      navigation={entries}
      currentOrg={withIdentity(currentOrg, frame)}
      triageCount={triageCount}
      searchNavigation={searchNavigationOf(
        entries,
        triageCount,
        frame?.triageTeams ?? []
      )}
    />
  )
}

/** The person's choice; unknown, and so hidden, until the frame answers. */
function useUsageRing(navigation: NavGroupDefinition[]): boolean {
  const frame = use(ShellFrameContext)
  return frame
    ? usageRingVisible(navigation, frame.interaction.usageRing)
    : false
}

export function FramePhoneShell({
  navigation,
  viewer,
  canTrackTime,
  ...props
}: Omit<
  ComponentProps<typeof PhoneShell>,
  'status' | 'timer' | 'navigation'
> & {
  navigation: NavGroupDefinition[]
  viewer: UsageViewer
  canTrackTime: boolean
}) {
  const entries = useNavigation(navigation)
  const showUsageRing = useUsageRing(entries)
  const viewerKey = JSON.stringify([viewer.orgId, viewer.userId])
  return (
    <PhoneShell
      {...props}
      navigation={entries}
      status={
        showUsageRing ? (
          <CompactOnly>
            <UsageControl key={viewerKey} viewer={viewer} />
          </CompactOnly>
        ) : null
      }
      timer={
        canTrackTime ? (
          <CompactOnly>
            <GlobalTimer key={`timer:${viewerKey}`} />
          </CompactOnly>
        ) : null
      }
    />
  )
}

/** The desktop usage ring and timer; a phone has them in its top bar. */
export function FrameFloatStrip({
  navigation,
  viewer,
  canTrackTime,
}: {
  navigation: NavGroupDefinition[]
  viewer: UsageViewer
  canTrackTime: boolean
}) {
  const showUsageRing = useUsageRing(useNavigation(navigation))
  if (!canTrackTime && !showUsageRing) return null
  const viewerKey = JSON.stringify([viewer.orgId, viewer.userId])
  return (
    <RegularOnly>
      <div
        className="ds-float-strip compact:hidden"
        data-timer={canTrackTime ? '' : undefined}
      >
        <div className="ds-float-strip-inner">
          {showUsageRing ? (
            <UsageControl key={viewerKey} viewer={viewer} />
          ) : null}
          {canTrackTime ? <GlobalTimer key={`timer:${viewerKey}`} /> : null}
        </div>
      </div>
    </RegularOnly>
  )
}

export function FrameInteractionPreferences({
  children,
}: {
  children: ReactNode
}) {
  const frame = use(ShellFrameContext)
  return (
    <InteractionPreferencesProvider
      settings={frame?.interaction ?? DEFAULT_INTERACTION_PREFERENCES}
    >
      {children}
    </InteractionPreferencesProvider>
  )
}

export function FrameShortcutsHost() {
  const frame = use(ShellFrameContext)
  return <ProjectsShortcutsHost triageEnabled={frame?.triageCount != null} />
}

export function FrameThemeBridge({ viewer }: { viewer: UsageViewer }) {
  const theme = use(ShellFrameContext)?.theme
  return theme ? (
    <PersonalThemeBridge
      key={`${viewer.orgId}:${viewer.userId}`}
      workspaceId={viewer.orgId}
      initial={theme}
    />
  ) : null
}
