import { z } from 'zod'
import { guidanceResolveResultSchema } from '@876/projects/guidance'
import { docsAreaContextSchema } from '@876/projects/contracts'
import { relevantDocsForWork } from './docs-reflex-context'
import { lintIssue, lintMilestone } from '@876/projects/contracts'
import { resolveAssignmentGuidance } from './guidance-tools'
import { withFirstUseCards } from './work-structure-cards'
import { resolveWorkSession, nativeWorkSessionKey } from './work-session'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  issuePrioritySchema,
  milestoneDetailSchema,
  projectSchema,
  trackingWarningSchema,
  workIntentSchema,
  workItemTypeSchema,
  issueSchema,
} from '@876/projects/contracts'
import { requireWriteCapability } from './authorization'
import { hasWriteScope, type Config } from './config'
import { toolError, toolSuccess, withToolErrorBoundary } from './format'
import { humanTitleWarnings } from './planning-diagnostics'

const roleSchema = z.enum(['bug', 'task', 'feature', 'goal', 'subtask'])
const milestoneSpecSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('none') }),
  z.strictObject({ mode: z.literal('reuse'), id: z.string().trim().min(1) }),
  z.strictObject({
    mode: z.literal('create'),
    key: z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/),
    name: z.string().trim().min(1).max(100),
    description: z.string().trim().max(10000).optional(),
    summary: z.string().trim().min(1).max(280).nullable().optional(),
    startDate: z.number().int().nonnegative().optional(),
    targetDate: z.number().int().nonnegative().optional(),
    ownerUserId: z.string().trim().min(1).optional(),
  }),
])
const parentSpecSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('none') }),
  z.strictObject({ mode: z.literal('reuse'), id: z.string().trim().min(1) }),
  z.strictObject({
    mode: z.literal('create'),
    title: z.string().trim().min(1).max(300),
    typeKey: z.string().trim().min(1).optional(),
    description: z.string().trim().max(10000).optional(),
  }),
])
const itemSpecSchema = z.discriminatedUnion('mode', [
  z.strictObject({
    mode: z.literal('reuse'),
    id: z.string().trim().min(1),
    typeRole: roleSchema.optional(),
    implementNow: z.boolean().default(false),
  }),
  z.strictObject({
    mode: z.literal('create'),
    title: z.string().trim().min(1).max(300),
    typeRole: roleSchema.optional(),
    typeKey: z.string().trim().min(1).optional(),
    description: z.string().trim().max(10000).optional(),
    priority: issuePrioritySchema.optional(),
    implementNow: z.boolean().default(false),
  }),
])

export const developmentWorkPrepareSchema = z
  .strictObject({
    project: z.string().trim().min(1).describe('Existing Project ID or key.'),
    intent: z
      .strictObject({
        shape: workIntentSchema.shape.shape.describe(
          'Tracking shape: exploration, bug, single-change, feature, or multi-issue work.'
        ),
        summary: z
          .string()
          .trim()
          .min(1)
          .max(500)
          .describe('Short durable summary of the authorized managed work.'),
      })
      .describe('Projects work-intake classification and tracking summary.'),
    milestone: milestoneSpecSchema
      .default({ mode: 'none' })
      .describe(
        'Whether to reuse/create a Milestone or leave work unmilestoned.'
      ),
    cycleId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Existing time-box Cycle ID to assign to newly linked work.'),
    parent: parentSpecSchema
      .default({ mode: 'none' })
      .describe(
        'Whether to reuse/create a parent Goal or leave work unparented.'
      ),
    items: z
      .array(itemSpecSchema)
      .max(25)
      .default([])
      .describe(
        'Existing or explicitly requested Issues; at most one may set implementNow to true.'
      ),
  })
  .superRefine((input, context) => {
    const implementing = input.items.filter((item) => item.implementNow)
    if (implementing.length > 1)
      context.addIssue({
        code: 'custom',
        message: 'Select at most one Issue to implement now.',
        path: ['items'],
      })
    if (
      input.intent.shape === 'exploration' &&
      (input.items.length > 0 ||
        input.parent.mode === 'create' ||
        input.milestone.mode === 'create')
    )
      context.addIssue({
        code: 'custom',
        message:
          'Exploration work stays in Capture/Plan and does not create implementation work here.',
        path: ['intent', 'shape'],
      })
  })

const preparedIssueSchema = z.strictObject({
  issue: issueSchema,
  created: z.boolean(),
  implementNow: z.boolean(),
})
const preparedParentSchema = z.strictObject({
  issue: issueSchema,
  created: z.boolean(),
})
const preparedMilestoneSchema = z.strictObject({
  milestone: milestoneDetailSchema,
  created: z.boolean(),
})
export const developmentWorkPrepareOutputSchema = z.strictObject({
  docs: docsAreaContextSchema.optional(),
  docsNotice: z.string().optional(),
  guidance: guidanceResolveResultSchema.optional(),
  guidanceMode: z.enum(['shadow', 'canary']).optional(),
  intent: workIntentSchema,
  project: projectSchema.pick({ id: true, key: true, name: true }),
  milestone: preparedMilestoneSchema.nullable(),
  parent: preparedParentSchema.nullable(),
  issues: z.array(preparedIssueSchema),
  executionStarted: z.literal(false),
  contested: z.boolean().default(false),
  trackingWarnings: z.array(trackingWarningSchema),
})

type Input = z.infer<typeof developmentWorkPrepareSchema>
type Role = z.infer<typeof roleSchema>
type WorkType = z.infer<typeof workItemTypeSchema>

function warning(code: string, message: string) {
  return { code, message }
}

function normalized(value: string) {
  return value.toLocaleLowerCase().replace(/[\s_-]+/g, '')
}

function defaultRole(shape: Input['intent']['shape']): Role | undefined {
  if (shape === 'bug') return 'bug'
  if (shape === 'single-change') return 'task'
  if (shape === 'feature' || shape === 'multi-issue-work') return 'feature'
  return undefined
}

function resolveType(role: Role, types: WorkType[], configuredRole?: string) {
  if (configuredRole) {
    return types.find(
      (type) => type.key === configuredRole || type.id === configuredRole
    )
  }
  const target = normalized(role)
  return types.find(
    (type) =>
      normalized(type.key) === target || normalized(type.name) === target
  )
}

function issueHasRole(
  issue: z.infer<typeof issueSchema>,
  role: Role,
  configuredRole?: string
) {
  if (configuredRole)
    return issue.type?.id === configuredRole || issue.typeKey === configuredRole
  return (
    normalized(issue.typeKey) === normalized(role) ||
    normalized(issue.type?.name ?? '') === normalized(role)
  )
}

function typeMatchesRole(
  type: { id?: string | null; key: string; name?: string | null },
  role: Role,
  configuredRole?: string
) {
  if (configuredRole)
    return type.id === configuredRole || type.key === configuredRole
  const target = normalized(role)
  return (
    normalized(type.key) === target || normalized(type.name ?? '') === target
  )
}

function typeMismatchWarning(
  shape: Input['intent']['shape'],
  type: { id?: string | null; key: string; name?: string | null },
  role: Role,
  policyRoles?: Record<string, string>,
  subject?: string
) {
  const configuredRole = policyRoles?.[role]
  if (typeMatchesRole(type, role, configuredRole)) return null

  if (
    (shape === 'feature' || shape === 'multi-issue-work') &&
    role === 'feature' &&
    typeMatchesRole(type, 'task', policyRoles?.task)
  )
    return warning(
      'projects/feature-defaulted-to-task',
      `${subject ?? 'The selected work item'} is a Task, while this session classified the work as a Feature. The mismatch is non-blocking and can be reconciled.`
    )

  return warning(
    'projects/work-item-type-mismatch',
    `${subject ?? 'The selected work item'} has type ${type.name ?? type.key}; the requested role is ${role}. Its type was not changed.`
  )
}

function matchingIssue(issues: z.infer<typeof issueSchema>[], title: string) {
  return issues.find((issue) => normalized(issue.title) === normalized(title))
}

async function resolveProject(
  client: ProjectsOperatorClient,
  organizationId: string,
  ref: string
) {
  if (ref.startsWith('prj_')) {
    const result = await client.projects.retrieve(organizationId, ref)
    return result.error
      ? { project: null, error: result.error }
      : { project: result.data, error: null }
  }
  const result = await client.projects.list(organizationId, {
    q: ref,
    limit: 100,
  })
  if (result.error) return { project: null, error: result.error }
  const key = ref.toLocaleUpperCase()
  const project = result.data.data.find(
    (candidate) => candidate.key.toLocaleUpperCase() === key
  )
  return project
    ? { project, error: null }
    : {
        project: null,
        error: {
          code: 'projects/project-not-found',
          message: `Project not found for key: ${ref}`,
        },
      }
}

async function searchIssue(
  client: ProjectsOperatorClient,
  organizationId: string,
  projectId: string,
  title: string
) {
  const result = await client.issues.list(organizationId, {
    project: projectId,
    q: title,
    limit: 10,
  })
  if (result.error) return { issue: null, error: result.error }
  return { issue: matchingIssue(result.data.data, title) ?? null, error: null }
}

export function registerDevelopmentWorkTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'development_work_prepare',
    {
      description:
        'Prepare new implementation intake. For known continuation use development_resume instead. Reuse matching IDs; create missing requested records. Preserve full specifications in versioned Plans. Select at most one implementNow Issue. Returns tracking and guidance; never creates a Run or starts execution.',
      inputSchema: developmentWorkPrepareSchema,
      outputSchema: developmentWorkPrepareOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (input) => {
      if (!hasWriteScope(config))
        return toolError(
          'projects/forbidden',
          'projects:write scope is required.'
        )
      // Intake may create milestones, issues, and hierarchy: orchestrator-only.
      const prepareAuthz = requireWriteCapability(config, 'work.prepare')
      if (prepareAuthz) return prepareAuthz

      const resolved = await resolveProject(
        client,
        config.organizationId,
        input.project
      )
      if (resolved.error) return toolError(resolved.error)
      const project = resolved.project
      if (!project) return toolError('projects/project-not-found')

      const trackingWarnings: z.infer<typeof trackingWarningSchema>[] = []
      if (input.milestone.mode === 'create') {
        trackingWarnings.push(
          ...humanTitleWarnings(input.milestone.name, input.milestone.key)
        )
        if (
          input.intent.shape === 'single-change' ||
          input.intent.shape === 'bug'
        )
          trackingWarnings.push(
            warning(
              'projects/unnecessary-milestone',
              'A single coherent change usually needs only an Issue. Reuse an existing Milestone when applicable; a new Milestone is usually unnecessary. The explicit creation request is still honored.'
            )
          )
      }
      if (input.parent.mode === 'create')
        trackingWarnings.push(...humanTitleWarnings(input.parent.title))
      for (const item of input.items)
        if (item.mode === 'create')
          trackingWarnings.push(...humanTitleWarnings(item.title))
      if (input.intent.shape === 'exploration')
        trackingWarnings.push(
          warning(
            'projects/exploration-use-plan',
            'Keep this exploration in a Capture or Plan; this tool does not create an Issue or Run for it.'
          )
        )
      const createRequested =
        input.parent.mode === 'create' ||
        input.items.some((item) => item.mode === 'create')
      const [policyResult, typeResult, workflowResult] = await Promise.all([
        client.delivery.policy.retrieve(config.organizationId, project.id),
        createRequested
          ? client.workItemTypes.list(config.organizationId)
          : Promise.resolve(null),
        createRequested
          ? client.workflowStates.list(config.organizationId)
          : Promise.resolve(null),
      ])
      const policy = policyResult.error ? null : policyResult.data
      if (policyResult.error)
        trackingWarnings.push(
          warning(
            'projects/type-role-policy-unavailable',
            'Could not read configured semantic work-item roles; creation uses exact configured role names when available.'
          )
        )
      const activeTypes =
        typeResult?.data?.data.filter((type) => type.archivedAt === null) ?? []
      if (typeResult?.error)
        trackingWarnings.push(
          warning(
            'projects/work-item-types-unavailable',
            'Could not load configured WorkItemTypes; requested Issues that need a semantic type will be left uncreated.'
          )
        )
      if (workflowResult?.error)
        trackingWarnings.push(
          warning(
            'projects/workflow-states-unavailable',
            'Could not verify active workflow states; issue creation will use the Project default.'
          )
        )
      else if (
        workflowResult &&
        !workflowResult.data.data.some((state) => state.archivedAt === null)
      )
        trackingWarnings.push(
          warning(
            'projects/no-active-workflow-state',
            'No active workflow state is configured; issue creation may be unavailable.'
          )
        )

      // Resolve and validate every explicit reference before creating any
      // hierarchy rows. A bad later ID must not leave an orpha Milestone or Goal.
      for (const typeKey of [
        ...(input.parent.mode === 'create' && input.parent.typeKey
          ? [input.parent.typeKey]
          : []),
        ...input.items.flatMap((item) =>
          item.mode === 'create' && item.typeKey ? [item.typeKey] : []
        ),
      ])
        if (!activeTypes.some((type) => type.key === typeKey))
          return toolError(
            'projects/invalid-request',
            `Configured WorkItemType key ${typeKey} is unavailable.`
          )

      let milestone: z.infer<typeof milestoneDetailSchema> | null = null
      if (input.milestone.mode === 'reuse') {
        const result = await client.milestones.retrieve(
          config.organizationId,
          input.milestone.id
        )
        if (result.error) return toolError(result.error)
        if (result.data.projectId !== project.id)
          return toolError(
            'projects/invalid-request',
            'The selected Milestone belongs to another Project.'
          )
        milestone = result.data
      }

      let cycleId: string | null = null
      if (input.cycleId) {
        const result = await client.cycles.retrieve(
          config.organizationId,
          input.cycleId
        )
        if (result.error) return toolError(result.error)
        if (result.data.projectId && result.data.projectId !== project.id)
          return toolError(
            'projects/invalid-request',
            'The selected Cycle belongs to another Project.'
          )
        cycleId = result.data.id
      }

      let parent: z.infer<typeof issueSchema> | null = null
      if (input.parent.mode === 'reuse') {
        const result = await client.issues.retrieve(
          config.organizationId,
          input.parent.id
        )
        if (result.error) return toolError(result.error)
        if (result.data.projectId !== project.id)
          return toolError(
            'projects/invalid-request',
            'The selected parent Issue belongs to another Project.'
          )
        parent = result.data
      }

      const reusedIssues = new Map<string, z.infer<typeof issueSchema>>()
      const reusedIssueResults = await Promise.all(
        input.items.flatMap((item) =>
          item.mode === 'reuse'
            ? [
                client.issues
                  .retrieve(config.organizationId, item.id)
                  .then((result) => ({ id: item.id, result })),
              ]
            : []
        )
      )
      for (const { id, result } of reusedIssueResults) {
        if (result.error) return toolError(result.error)
        if (result.data.projectId !== project.id)
          return toolError(
            'projects/invalid-request',
            `Issue ${result.data.identifier} belongs to another Project.`
          )
        reusedIssues.set(id, result.data)
      }

      for (const item of input.items) {
        if (item.mode !== 'reuse') continue
        const role = item.typeRole ?? defaultRole(input.intent.shape)
        if (!role) continue
        const issue = reusedIssues.get(item.id)
        if (!issue) continue
        const mismatch = typeMismatchWarning(
          input.intent.shape,
          {
            id: issue.type?.id,
            key: issue.typeKey,
            name: issue.type?.name,
          },
          role,
          policy?.workItemRoles,
          issue.identifier
        )
        if (mismatch) trackingWarnings.push(mismatch)
      }

      let milestoneCreated = false
      if (input.milestone.mode === 'create') {
        const requestedMilestone = input.milestone
        const result = await client.milestones.list(
          config.organizationId,
          project.id
        )
        if (result.error) return toolError(result.error)
        milestone =
          result.data.data.find(
            (candidate) =>
              candidate.key === requestedMilestone.key ||
              normalized(candidate.name) === normalized(requestedMilestone.name)
          ) ?? null
        if (!milestone) {
          const created = await client.milestones.create(
            config.organizationId,
            {
              projectId: project.id,
              key: requestedMilestone.key,
              name: requestedMilestone.name,
              ...(requestedMilestone.description !== undefined
                ? { description: requestedMilestone.description }
                : {}),
              ...(requestedMilestone.summary !== undefined
                ? { summary: requestedMilestone.summary }
                : {}),
              ...(requestedMilestone.startDate !== undefined
                ? { startDate: requestedMilestone.startDate }
                : {}),
              ...(requestedMilestone.targetDate !== undefined
                ? { targetDate: requestedMilestone.targetDate }
                : {}),
              ...(requestedMilestone.ownerUserId !== undefined
                ? { ownerUserId: requestedMilestone.ownerUserId }
                : {}),
            }
          )
          if (created.error) return toolError(created.error)
          milestone = created.data
          milestoneCreated = true
        }
      }

      let parentCreated = false
      if (input.parent.mode === 'reuse') {
        if (parent && !issueHasRole(parent, 'goal', policy?.workItemRoles.goal))
          trackingWarnings.push(
            warning(
              'projects/parent-type-mismatch',
              `${parent.identifier} is being used as a parent, but is not configured as an Goal.`
            )
          )
      } else if (input.parent.mode === 'create') {
        const requestedParent = input.parent
        const search = await searchIssue(
          client,
          config.organizationId,
          project.id,
          requestedParent.title
        )
        if (search.error) return toolError(search.error)
        parent = search.issue
        if (parent && !issueHasRole(parent, 'goal', policy?.workItemRoles.goal))
          trackingWarnings.push(
            warning(
              'projects/parent-type-mismatch',
              `${parent.identifier} already exists with type ${parent.type?.name ?? parent.typeKey}; it was reused as the selected parent.`
            )
          )
        if (!parent) {
          const type = resolveType(
            'goal',
            activeTypes,
            policy?.workItemRoles.goal
          )
          const typeKey = requestedParent.typeKey ?? type?.key
          if (!typeKey) {
            trackingWarnings.push(
              warning(
                'projects/goal-role-unavailable',
                'The configured Goal role is unavailable; no parent Issue was created.'
              )
            )
          } else {
            const created = await client.issues.create(config.organizationId, {
              projectId: project.id,
              title: requestedParent.title,
              typeKey,
              ...(milestone ? { milestoneId: milestone.id } : {}),
              ...(cycleId ? { cycleId } : {}),
              ...(requestedParent.description
                ? { description: requestedParent.description }
                : {}),
            })
            if (created.error) return toolError(created.error)
            parent = created.data
            parentCreated = true
          }
        }
      }

      if (parent && !parentCreated) {
        const updates: { milestoneId?: string; cycleId?: string } = {}
        if (milestone) {
          if (!parent.milestone) updates.milestoneId = milestone.id
          else if (parent.milestone.id !== milestone.id)
            trackingWarnings.push(
              warning(
                'projects/milestone-membership-mismatch',
                `${parent.identifier} is already assigned to ${parent.milestone.name}; it was not silently moved to ${milestone.name}.`
              )
            )
        }
        if (cycleId) {
          if (!parent.cycleId) updates.cycleId = cycleId
          else if (parent.cycleId !== cycleId)
            trackingWarnings.push(
              warning(
                'projects/cycle-membership-mismatch',
                `${parent.identifier} is already assigned to another Cycle; it was not silently moved.`
              )
            )
        }
        if (Object.keys(updates).length > 0) {
          const updated = await client.issues.update(
            config.organizationId,
            parent.id,
            updates
          )
          if (updated.error) return toolError(updated.error)
          parent = updated.data
        }
      }

      const preparedIssues: z.infer<typeof preparedIssueSchema>[] = []
      for (const item of input.items) {
        if (item.mode === 'reuse') {
          let issue = reusedIssues.get(item.id)!
          const updates: {
            milestoneId?: string
            cycleId?: string
            parentIssueId?: string
          } = {}
          if (milestone) {
            if (!issue.milestone) updates.milestoneId = milestone.id
            else if (issue.milestone.id !== milestone.id)
              trackingWarnings.push(
                warning(
                  'projects/milestone-membership-mismatch',
                  `${issue.identifier} is already assigned to ${issue.milestone.name}; it was not silently moved to ${milestone.name}.`
                )
              )
          }
          if (cycleId) {
            if (!issue.cycleId) updates.cycleId = cycleId
            else if (issue.cycleId !== cycleId)
              trackingWarnings.push(
                warning(
                  'projects/cycle-membership-mismatch',
                  `${issue.identifier} is already assigned to another Cycle; it was not silently moved.`
                )
              )
          }
          if (parent) {
            if (!issue.parentIssueId) updates.parentIssueId = parent.id
            else if (issue.parentIssueId !== parent.id)
              trackingWarnings.push(
                warning(
                  'projects/parent-mismatch',
                  `${issue.identifier} already has a different parent Issue; its hierarchy was not silently changed.`
                )
              )
          }
          if (Object.keys(updates).length > 0) {
            const updated = await client.issues.update(
              config.organizationId,
              issue.id,
              updates
            )
            if (updated.error) return toolError(updated.error)
            issue = updated.data
          }
          preparedIssues.push({
            issue,
            created: false,
            implementNow: item.implementNow,
          })
          continue
        }

        const role = item.typeRole ?? defaultRole(input.intent.shape) ?? 'task'
        const type = resolveType(role, activeTypes, policy?.workItemRoles[role])
        const typeKey = item.typeKey ?? type?.key
        const search = await searchIssue(
          client,
          config.organizationId,
          project.id,
          item.title
        )
        if (search.error) return toolError(search.error)
        let issue = search.issue
        let createdIssue = false
        if (issue) {
          const mismatch = typeMismatchWarning(
            input.intent.shape,
            {
              id: issue.type?.id,
              key: issue.typeKey,
              name: issue.type?.name,
            },
            role,
            policy?.workItemRoles,
            issue.identifier
          )
          if (mismatch) trackingWarnings.push(mismatch)
          else if (typeKey && issue.typeKey !== typeKey)
            trackingWarnings.push(
              warning(
                'projects/work-item-type-mismatch',
                `${issue.identifier} already exists with type ${issue.type?.name ?? issue.typeKey}; the requested type key is ${typeKey}. It was reused without changing its type.`
              )
            )
        } else if (item.typeKey) {
          const selectedType = activeTypes.find(
            (candidate) => candidate.key === item.typeKey
          )
          if (selectedType) {
            const mismatch = typeMismatchWarning(
              input.intent.shape,
              selectedType,
              role,
              policy?.workItemRoles,
              `New work “${item.title}”`
            )
            if (mismatch) trackingWarnings.push(mismatch)
          }
        }
        if (!issue && !typeKey) {
          trackingWarnings.push(
            warning(
              `projects/${role}-role-unavailable`,
              `No configured ${role} WorkItemType was found; ${item.title} was left uncreated.`
            )
          )
          continue
        }
        if (!issue) {
          const created = await client.issues.create(config.organizationId, {
            projectId: project.id,
            title: item.title,
            typeKey,
            ...(item.description ? { description: item.description } : {}),
            ...(item.priority ? { priority: item.priority } : {}),
            ...(milestone ? { milestoneId: milestone.id } : {}),
            ...(cycleId ? { cycleId } : {}),
            ...(parent ? { parentIssueId: parent.id } : {}),
          })
          if (created.error) return toolError(created.error)
          issue = created.data
          createdIssue = true
        } else {
          const updates: {
            milestoneId?: string
            cycleId?: string
            parentIssueId?: string
          } = {}
          if (milestone) {
            if (!issue.milestone) updates.milestoneId = milestone.id
            else if (issue.milestone.id !== milestone.id)
              trackingWarnings.push(
                warning(
                  'projects/milestone-membership-mismatch',
                  `${issue.identifier} is already assigned to ${issue.milestone.name}; it was not silently moved to ${milestone.name}.`
                )
              )
          }
          if (cycleId) {
            if (!issue.cycleId) updates.cycleId = cycleId
            else if (issue.cycleId !== cycleId)
              trackingWarnings.push(
                warning(
                  'projects/cycle-membership-mismatch',
                  `${issue.identifier} is already assigned to another Cycle; it was not silently moved.`
                )
              )
          }
          if (parent) {
            if (!issue.parentIssueId) updates.parentIssueId = parent.id
            else if (issue.parentIssueId !== parent.id)
              trackingWarnings.push(
                warning(
                  'projects/parent-mismatch',
                  `${issue.identifier} already has a different parent Issue; its hierarchy was not silently changed.`
                )
              )
          }
          if (Object.keys(updates).length > 0) {
            const updated = await client.issues.update(
              config.organizationId,
              issue.id,
              updates
            )
            if (updated.error) return toolError(updated.error)
            issue = updated.data
          }
        }
        preparedIssues.push({
          issue,
          created: createdIssue,
          implementNow: item.implementNow,
        })
      }

      if (input.intent.shape === 'multi-issue-work' && !milestone)
        trackingWarnings.push(
          warning(
            'projects/multi-issue-work-without-milestone',
            'This multi-issue work has no Milestone. Group its shared observable result in one Milestone and preserve the complete specification in a versioned Plan. Headings, tracks and agent assignments are not separate Milestones.'
          )
        )
      const selected = preparedIssues.find((item) => item.implementNow)
      let contested = false
      if (selected) {
        const observed = await client.delivery.active.list(
          config.organizationId,
          {
            projectId: project.id,
            issue: selected.issue.id,
            liveOnly: true,
            limit: 1,
          }
        )
        if (observed.error)
          trackingWarnings.push(
            warning(
              'projects/presence-unconfirmed',
              'Could not inspect related execution presence; verify ownership before taking over work.'
            )
          )
        else {
          contested = observed.data.data.some(
            (work) => work.presence?.state === 'live'
          )
          if (contested)
            trackingWarnings.push(
              warning(
                'projects/contested-work',
                'Another execution holds a live lease on the selected Issue. Do not take over; coordinate or choose unrelated work.'
              )
            )
        }
      }
      if (input.intent.shape !== 'exploration' && !selected)
        trackingWarnings.push(
          warning(
            'projects/no-implementation-issue-selected',
            'No concrete Issue was selected for implementation. Select one before creating a Run.'
          )
        )

      if (preparedIssues.length > 0 && !nativeWorkSessionKey())
        trackingWarnings.push(
          warning(
            'projects/native-session-unbound',
            'Work records were prepared, but work authorization and Live admission cannot start without native session identity. Reconnect the MCP server with host-supplied request metadata or a dedicated native session environment.'
          )
        )

      for (const prepared of preparedIssues) {
        if (nativeWorkSessionKey()) {
          const session = await resolveWorkSession(client, config, project.id)
          if (session.error) return toolError(session.error)
          const authorization =
            await client.delivery.sessions.recordAuthorization(
              config.organizationId,
              session.data.id,
              {
                issueId: prepared.issue.id,
                sourceRef: `prepare:${prepared.issue.id}:${crypto.randomUUID()}`,
                authorizedActions: prepared.implementNow
                  ? ['record', 'implement', 'fix']
                  : ['record'],
                revokes: prepared.implementNow
                  ? []
                  : ['implement', 'fix', 'verify', 'integrate'],
                prohibitions: [],
                liftProhibitions: [],
                evidenceQuote: input.intent.summary,
                source: 'operator',
              }
            )
          if (authorization.error) return toolError(authorization.error)
        }
        if (prepared.created)
          for (const lint of lintIssue({ title: prepared.issue.title }))
            trackingWarnings.push(
              warning(
                `projects/${lint.code.toLowerCase().replace(/_/g, '-')}`,
                `${prepared.issue.identifier}: ${lint.message}`
              )
            )
      }
      if (milestone && milestoneCreated)
        for (const lint of lintMilestone({
          name: milestone.name,
          contributingIssueCount: preparedIssues.length,
        }))
          trackingWarnings.push(
            warning(
              `projects/${lint.code.toLowerCase().replace(/_/g, '-')}`,
              `Milestone ${milestone.key}: ${lint.message}`
            )
          )

      const workIntent = workIntentSchema.parse({
        shape: input.intent.shape,
        summary: input.intent.summary,
        projectId: project.id,
        ...(milestone ? { milestoneId: milestone.id } : {}),
        ...(parent ? { parentIssueId: parent.id } : {}),
        ...(selected ? { issueId: selected.issue.id } : {}),
      })
      const output = developmentWorkPrepareOutputSchema.parse({
        intent: workIntent,
        project: { id: project.id, key: project.key, name: project.name },
        milestone: milestone ? { milestone, created: milestoneCreated } : null,
        parent: parent ? { issue: parent, created: parentCreated } : null,
        issues: preparedIssues,
        executionStarted: false,
        contested,
        trackingWarnings,
      })
      return toolSuccess(
        withFirstUseCards(
          [
            `${project.key} — ${input.intent.shape}: ${input.intent.summary}`,
            ...(milestone
              ? [`Milestone: ${milestone.key} — ${milestone.name}`]
              : []),
            ...(cycleId ? [`Cycle: ${cycleId}`] : []),
            ...(parent
              ? [`Parent: ${parent.identifier} — ${parent.title}`]
              : []),
            ...preparedIssues.map(
              ({ issue, implementNow }) =>
                `${issue.identifier} [${issue.type?.name ?? issue.typeKey}]${implementNow ? ' — selected for implementation' : ''} ${issue.title}`
            ),
            ...trackingWarnings.map((item) => `Warning: ${item.message}`),
            'No Run or execution was started.',
          ].join('\n'),
          'development_work_prepare'
        ),
        {
          ...output,
          ...(await relevantDocsForWork(
            client,
            config.organizationId,
            project.id,
            input.intent.summary
          )),
          guidanceMode: config.guidanceMode ?? 'shadow',
          guidance: await resolveAssignmentGuidance(client, config, {
            workIntent:
              input.intent.shape === 'exploration'
                ? 'investigation'
                : 'implementation',
            projectId: project.id,
          }),
        }
      )
    })
  )
}
