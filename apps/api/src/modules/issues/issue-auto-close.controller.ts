import { z } from 'zod'
import {
  issueAutoCloseInputSchema,
  issueAutoCloseUpdateSchema,
  type IssueAutoCloseInput,
} from '@876/projects/contracts'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { teamContext, teamEndpoint } from '../teams/teams.controller.js'
import { assertTeamOwner, TeamOperationError } from '../teams/teams.service.js'
import { listEffectiveWorkflowStates } from '../work-structure/work-structure.service.js'
import {
  getAutoClosePolicy,
  isClosedCategory,
  isOpenCategory,
  previewAutoClose,
  saveAutoClosePolicy,
} from './issue-auto-close.repository.js'

async function authorized(
  req: { params: unknown },
  res: Parameters<typeof teamContext>[0]
) {
  const { principal } = teamContext(res)
  const { teamId } = z
    .object({ teamId: z.string().trim().min(1) })
    .parse(req.params)
  await assertTeamOwner(principal, teamId)
  if (principal.memberType !== 'member')
    throw new TeamOperationError('projects/forbidden')
  return { tenantId: principal.tenantId, teamId }
}

type Scope = Awaited<ReturnType<typeof authorized>>
async function options(scope: Scope) {
  return (await listEffectiveWorkflowStates(scope.tenantId, scope.teamId))
    .filter(
      (state) =>
        state.archivedAt == null &&
        (isOpenCategory(state.category) || isClosedCategory(state.category))
    )
    .map((state) => ({
      id: state.id,
      name: state.name,
      closed: isClosedCategory(state.category),
    }))
}

async function validPolicy(scope: Scope, policy: IssueAutoCloseInput) {
  const states = await options(scope)
  return (
    policy.eligibleStateIds.every((id) =>
      states.some((state) => state.id === id && !state.closed)
    ) &&
    states.some(
      (state) => state.id === policy.destinationStateId && state.closed
    )
  )
}

export const get = teamEndpoint(async (req, res) => {
  const scope = await authorized(req, res)
  const [saved, states] = await Promise.all([
    getAutoClosePolicy(scope),
    options(scope),
  ])
  return sendProjectsResult(res, { data: { ...saved, states }, error: null })
})

export const preview = teamEndpoint(async (req, res) => {
  const scope = await authorized(req, res)
  const policy = issueAutoCloseInputSchema.parse(req.body)
  if (!(await validPolicy(scope, policy)))
    return sendProjectsError(res, 'projects/invalid-request')
  const result = await previewAutoClose(scope, policy, nowUnixSeconds())
  return sendProjectsResult(res, { data: result, error: null })
})

export const put = teamEndpoint(async (req, res) => {
  const scope = await authorized(req, res)
  const { policy, expectedRevision, previewCount } =
    issueAutoCloseUpdateSchema.parse(req.body)
  const now = nowUnixSeconds()
  if (policy) {
    if (!(await validPolicy(scope, policy)))
      return sendProjectsError(res, 'projects/invalid-request')
    if (
      previewCount === null ||
      (await previewAutoClose(scope, policy, now)).eligible !== previewCount
    )
      return sendProjectsError(res, 'projects/issue-auto-close-preview-changed')
  }
  const revision = await saveAutoClosePolicy(
    scope,
    policy,
    expectedRevision,
    now
  )
  if (!revision)
    return sendProjectsError(res, 'projects/issue-auto-close-policy-conflict')
  return sendProjectsResult(res, { data: { policy, revision }, error: null })
})
