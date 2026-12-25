import {
  INTERACTION_PREFERENCES_KEY,
  PERSONAL_THEME_KEY,
} from '@876/projects/preferences'
import {
  appFramePartSchema,
  customModuleSchema,
  workspaceIdentitySchema,
  type AppFrame,
  type AppFramePart,
} from '@876/projects/contracts'
import { isProjectsError } from '../../http/errors.js'
import { getLogger } from '../../platform/logger.js'
import { countUnreadNotifications } from '../automation/index.js'
import { listModules as listCustomModules } from '../custom-modules/index.js'
import {
  retrieve as retrievePreference,
  type PreferenceActor,
} from '../preferences/index.js'
import type { AccessibleProjectScope } from '../software/project-access.js'
import { listTriageEnabledTeams, loadTeamContext } from '../teams/index.js'
import { readWorkspaceIdentity } from '../tenants/index.js'
import { countTriageByTeam } from '../work-structure/index.js'

export type AppFrameViewer = {
  organizationId: string
  tenantId: string
  userId: string
  /** Set only when the person's own session token was verified. */
  sessionUserId: string | undefined
  actorMembershipId: string | undefined
  /** The workspace identity rule: a verified person with access, not an agent. */
  isVerifiedMember: boolean
  /** The modules in use; null when they cannot be resolved. */
  modules: () => Promise<string[] | null>
  /** Which projects the caller may see; null when unrestricted. */
  projectScope: () => Promise<AccessibleProjectScope | null>
  preferenceActor: PreferenceActor
}

async function readCustomModules(
  viewer: AppFrameViewer,
  modules: Promise<string[]>
): Promise<AppFrame['customModules']> {
  if (!(await modules).includes('custom-data')) return []
  const listed = await listCustomModules(viewer.organizationId)
  if (listed.error) throw new Error(listed.error.code)
  return customModuleSchema.array().parse(listed.data)
}

async function readWorkspace(viewer: AppFrameViewer) {
  if (!viewer.isVerifiedMember) throw new Error('projects/forbidden')
  return workspaceIdentitySchema
    .nullable()
    .parse(await readWorkspaceIdentity(viewer.organizationId))
}

async function readUnreadCount(
  viewer: AppFrameViewer,
  modules: Promise<string[]>
) {
  if (!(await modules).includes('projects')) return 0
  return countUnreadNotifications(
    viewer.organizationId,
    viewer.userId,
    await viewer.projectScope()
  )
}

async function readTriageTeams(
  viewer: AppFrameViewer,
  modules: Promise<string[]>
): Promise<AppFrame['triageTeams']> {
  if (!(await modules).includes('projects')) return []
  const loaded = await loadTeamContext({
    organizationId: viewer.organizationId,
    sessionUserId: viewer.sessionUserId,
    actorMembershipId: viewer.actorMembershipId,
    requireTeamsSchema: true,
  })
  // Teams being off, or not this person's, is an answer rather than a failure.
  if (loaded.error) return []
  const { principal } = loaded.context
  const teams = await listTriageEnabledTeams(principal)
  const counts = await countTriageByTeam(
    principal.tenantId,
    teams.map((team) => team.id)
  )
  return teams.map((team) => ({ ...team, count: counts.get(team.id) ?? 0 }))
}

async function readPreference(viewer: AppFrameViewer, key: string) {
  const result = await retrievePreference(
    viewer.organizationId,
    key,
    { userId: viewer.userId, teamIds: [] },
    viewer.preferenceActor
  )
  if (isProjectsError(result)) throw new Error(result.code)
  return result
}

/**
 * Reads every part together. Each fails alone: it answers with its empty value
 * and is named in `unavailable`, so an empty part is never mistaken for a read.
 */
export async function retrieveAppFrame(
  viewer: AppFrameViewer
): Promise<AppFrame> {
  const failed = new Set<AppFramePart>()
  async function part<T>(
    name: AppFramePart,
    empty: T,
    read: () => Promise<T>
  ): Promise<T> {
    try {
      return await read()
    } catch (error) {
      getLogger('app-frame').warn(
        { err: error, organizationId: viewer.organizationId, part: name },
        'app_frame.part_unavailable'
      )
      failed.add(name)
      return empty
    }
  }

  // Three parts ask which modules are in use; it is read once for all of them.
  const modules = viewer.modules().then((keys) => {
    if (!keys) throw new Error('projects/identity-unavailable')
    return keys
  })
  modules.catch(() => undefined)

  const [
    customModules,
    workspace,
    unreadNotificationCount,
    triageTeams,
    interaction,
    theme,
  ] = await Promise.all([
    part('customModules', [], () => readCustomModules(viewer, modules)),
    part('workspace', null, () => readWorkspace(viewer)),
    part('unreadNotificationCount', 0, () => readUnreadCount(viewer, modules)),
    part('triageTeams', [], () => readTriageTeams(viewer, modules)),
    part('preferences.interaction', null, () =>
      readPreference(viewer, INTERACTION_PREFERENCES_KEY)
    ),
    part('preferences.theme', null, () =>
      readPreference(viewer, PERSONAL_THEME_KEY)
    ),
  ])

  return {
    customModules,
    workspace,
    unreadNotificationCount,
    triageTeams,
    preferences: { interaction, theme },
    unavailable: appFramePartSchema.options.filter((name) => failed.has(name)),
  }
}
