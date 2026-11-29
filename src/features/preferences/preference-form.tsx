import type {
  PreferenceDefinitionSummary,
  PreferenceScopeType,
  ResolvedPreference,
} from '@876/projects'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { PreferenceRow } from './preference-row.js'

const GROUP_HEADINGS: Record<string, string> = {
  planning: 'Planning',
  writing: 'Writing',
  delegation: 'Delegation',
  usage: 'Usage',
  'live-view': 'Live view',
  docs: 'Documentation',
}

const ORDERED_GROUPS = [
  'planning',
  'writing',
  'delegation',
  'usage',
  'live-view',
  'docs',
]

export interface PreferenceFormProps {
  definitions: PreferenceDefinitionSummary[]
  values: ResolvedPreference[]
  scope: {
    type: PreferenceScopeType
    id: string
    projectId?: string
  }
  canEdit: boolean
  returnTo: string
}

export function PreferenceForm({
  definitions,
  values,
  scope,
  canEdit,
  returnTo,
}: PreferenceFormProps) {
  const scopedDefinitions = definitions.filter((d) =>
    d.scopes.includes(scope.type)
  )

  const distinctGroups = Array.from(
    new Set(scopedDefinitions.map((d) => d.group))
  )

  const orderedGroups = [
    ...ORDERED_GROUPS.filter((g) => distinctGroups.includes(g)),
    ...distinctGroups.filter((g) => !ORDERED_GROUPS.includes(g)),
  ]

  return (
    <div className="flex flex-col gap-6">
      {orderedGroups.map((group) => {
        const groupDefs = scopedDefinitions.filter((d) => d.group === group)
        if (groupDefs.length === 0) return null
        const heading = GROUP_HEADINGS[group] ?? group

        return (
          <div key={group} className="flex flex-col gap-2">
            <ProjectsSectionHeading title={heading} />
            <ProjectsCard padding={false}>
              <ul className="divide-line divide-y">
                {groupDefs.map((def) => {
                  const resolved = values.find((v) => v.key === def.key)
                  return (
                    <PreferenceRow
                      key={def.key}
                      definition={def}
                      resolved={resolved}
                      scope={scope}
                      canEdit={canEdit}
                      returnTo={returnTo}
                    />
                  )
                })}
              </ul>
            </ProjectsCard>
          </div>
        )
      })}
    </div>
  )
}
