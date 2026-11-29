import type { z } from 'zod'
import type {
  GuidanceArtifact,
  GuidanceStats,
  guidanceKindSchema,
  guidanceScopeTypeSchema,
  guidanceSourceModeSchema,
} from '@876/projects/guidance'

type GuidanceKind = z.infer<typeof guidanceKindSchema>
type GuidanceScopeType = z.infer<typeof guidanceScopeTypeSchema>
type GuidanceSourceMode = z.infer<typeof guidanceSourceModeSchema>

export type {
  GuidanceArtifact,
  GuidanceKind,
  GuidanceScopeType,
  GuidanceSourceMode,
  GuidanceStats,
}

export type ProjectOption = {
  id: string
  name: string
  key: string
}

export type RepositoryOption = {
  id: string
  name: string
}

export type RepositoryRuleState = 'in-sync' | 'behind' | 'edited'

export type RepositoryRuleStatus = {
  repositoryId: string
  repositoryName: string
  state: RepositoryRuleState
  expectedMarkdown: string
  observedMarkdown: string
  revisionNumber: number | null
}

export type SharedRuleItem = {
  id: string
  slug: string
  title: string
  kind: GuidanceKind
  scopeType: GuidanceScopeType
  scopeId: string | null
  sourceMode: GuidanceSourceMode | null
  status: GuidanceArtifact['status']
  revisionNumber: number | null
  projectIds: string[]
  repositoryIds: string[]
  stats: GuidanceStats
  large: boolean
  repositoryStatuses: RepositoryRuleStatus[]
}

export type ProjectRuleSource = 'organization' | 'team' | 'project' | 'mirrored'

export type ProjectRuleItem = {
  id: string
  slug: string
  title: string
  kind: GuidanceKind
  source: ProjectRuleSource
  sourceDetail: string | null
  revisionNumber: number | null
  stats: GuidanceStats
  large: boolean
  canPromote: boolean
  repositoryIds: string[]
}

export type ProjectRepositoryTotal = {
  repositoryId: string
  repositoryName: string
  ruleCount: number
  tokensEstimate: number
  lines: number
  large: boolean
}

export type OrganizationSharedRulesData = {
  sharedRules: SharedRuleItem[]
  mirroredRules: SharedRuleItem[]
  projects: ProjectOption[]
  repositories: RepositoryOption[]
  warningLines: number
  error: string | null
}

export type ProjectRulesData = {
  rules: ProjectRuleItem[]
  repositoryTotals: ProjectRepositoryTotal[]
  warningLines: number
  error: string | null
}
