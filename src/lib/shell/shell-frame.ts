import 'server-only'

import type { AppFrame } from '@876/projects/contracts'
import { DEFAULT_INTERACTION_PREFERENCES } from '@876/projects/preferences'
import * as Sentry from '@sentry/nextjs'

import {
  orgScopeModules,
  resolveCustomModuleNavEntries,
  visibleModules,
} from '@/lib/custom-modules/module-access'
import { toInteractionPreferences } from '@/lib/personalization/interaction-preferences'
import { toPersonalTheme } from '@/lib/personalization/personal-theme'
import type { ShellFrameData } from '@/types/shell-frame'

import { readAppFrame } from './app-frame.js'

function customNavigation(
  modules: AppFrame['customModules'],
  roleKeys: readonly string[] | null
): ShellFrameData['customNavigation'] {
  // Without confirmed access there are no role keys to judge a module by.
  if (!roleKeys) return []
  const visible = visibleModules(orgScopeModules(modules), roleKeys)
  return visible.length > 0 ? [resolveCustomModuleNavEntries(visible)] : []
}

function fromFrame(
  viewerKey: string,
  frame: AppFrame | null,
  roleKeys: readonly string[] | null
): ShellFrameData {
  const teams = frame?.triageTeams ?? []
  const { interaction, theme } = frame?.preferences ?? {}
  return {
    viewerKey,
    customNavigation: customNavigation(frame?.customModules ?? [], roleKeys),
    identity: frame?.workspace ?? null,
    notificationCount: frame?.unreadNotificationCount ?? 0,
    triageCount:
      teams.length > 0
        ? teams.reduce((total, team) => total + team.count, 0)
        : null,
    triageTeams: teams.map(({ id, name }) => ({ id, name })),
    interaction: interaction
      ? toInteractionPreferences(interaction).settings
      : DEFAULT_INTERACTION_PREFERENCES,
    theme: theme ? toPersonalTheme(theme) : null,
  }
}

/**
 * The frame's optional parts, to be started and not awaited. It never rejects:
 * a failure shows the frame without badges, with default preferences.
 */
export async function readShellFrame({
  organizationId,
  userId,
  roleKeys,
}: {
  organizationId: string
  userId: string
  roleKeys: readonly string[] | null
}): Promise<ShellFrameData> {
  const viewerKey = JSON.stringify([organizationId, userId])
  try {
    const result = await readAppFrame(organizationId, userId)
    if (result.error)
      Sentry.captureMessage('Projects app frame unavailable', {
        level: 'error',
        extra: { errorCode: result.error.code },
      })
    return fromFrame(viewerKey, result.data, roleKeys)
  } catch {
    Sentry.captureMessage('Projects app frame unavailable', { level: 'error' })
    return fromFrame(viewerKey, null, roleKeys)
  }
}
