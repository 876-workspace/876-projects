import type { WorkspaceIcon } from '@876/projects/contracts'
import type {
  InteractionPreferences,
  PersonalTheme,
} from '@876/projects/preferences'
import type { NavGroupDefinition } from '@876/projects/shared/core/access/index'

/**
 * The optional parts of the signed-in frame. It arrives after the frame, in one
 * request; until then the frame shows none of them.
 */
export type ShellFrameData = {
  /** The organization and person these values belong to. */
  viewerKey: string
  customNavigation: NavGroupDefinition[]
  /** The organization's saved Projects name and icon. */
  identity: { name: string; icon: WorkspaceIcon } | null
  notificationCount: number
  /** Null hides Triage: no Team of the person's has it on. */
  triageCount: number | null
  triageTeams: Array<{ id: string; name: string }>
  interaction: InteractionPreferences
  theme: { value: PersonalTheme; revision: number } | null
}
