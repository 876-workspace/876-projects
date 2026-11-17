import { developmentTrackingPolicySchema } from '@876/projects'
import type { UpdateDevelopmentTrackingPolicyInput } from '@876/projects'

import {
  booleanValue,
  confirmGuard,
  emit,
  enumValue,
  OperatorUsageError,
  parseJsonOption,
  requirePositional,
  runOperator,
  stringOption,
  unwrap,
  type OperatorContext,
  type OptionSpec,
  type ParsedOptions,
} from './shared.js'

export const POLICY_USAGE = [
  '       eight76 policy show <project> [--json]         Show the project development tracking policy',
  '       eight76 policy set <project> --yes [--tracking-mode <m>] [--plan-policy <p>] [--native-task-sync true|false] [--brief-policy <p>] [--report-policy <p>] [--verification-policy <p>] [--docs-impact-policy <p>] [--docs-enforcement-policy <p>] [--docs-rigor <r>] [--docs-signoff-policy <p>] [--decision-approval <a>] [--child-result-visibility <v>] [--repository-bootstrap-policy <p>] [--verification-reuse allowed|never] [--work-item-roles <json>] [--execution-rules <json>] [--json]',
]

const shape = developmentTrackingPolicySchema.shape

/** Enum flags, named after the SDK field in kebab-case. */
const ENUM_FIELDS = {
  'tracking-mode': ['trackingMode', shape.trackingMode.options],
  'plan-policy': ['planPolicy', shape.planPolicy.options],
  'brief-policy': ['briefPolicy', shape.briefPolicy.options],
  'report-policy': ['reportPolicy', shape.reportPolicy.options],
  'verification-policy': [
    'verificationPolicy',
    shape.verificationPolicy.options,
  ],
  'docs-impact-policy': ['docsImpactPolicy', shape.docsImpactPolicy.options],
  'docs-enforcement-policy': [
    'docsEnforcementPolicy',
    shape.docsEnforcementPolicy.unwrap().options,
  ],
  'docs-rigor': ['docsRigor', shape.docsRigor.unwrap().options],
  'docs-signoff-policy': [
    'docsSignoffPolicy',
    shape.docsSignoffPolicy.unwrap().options,
  ],
  'decision-approval': [
    'decisionApproval',
    shape.decisionApproval.unwrap().options,
  ],
  'child-result-visibility': [
    'childResultVisibility',
    shape.childResultVisibility.options,
  ],
  'repository-bootstrap-policy': [
    'repositoryBootstrapPolicy',
    shape.repositoryBootstrapPolicy.options,
  ],
  'verification-reuse': ['verificationReuse', ['allowed', 'never']],
} as const satisfies Record<string, readonly [string, readonly string[]]>

const SET_OPTIONS: OptionSpec = {
  ...Object.fromEntries(
    Object.keys(ENUM_FIELDS).map((flag) => [flag, { type: 'string' }])
  ),
  'native-task-sync': { type: 'string' },
  'work-item-roles': { type: 'string' },
  'execution-rules': { type: 'string' },
  yes: { type: 'boolean' },
}

export function policyInputFrom(
  parsed: ParsedOptions
): UpdateDevelopmentTrackingPolicyInput {
  const input: Record<string, unknown> = {}
  for (const [flag, [field, allowed]] of Object.entries(ENUM_FIELDS)) {
    const raw = stringOption(parsed, flag)
    if (raw !== undefined) input[field] = enumValue(flag, raw, allowed)
  }
  const sync = stringOption(parsed, 'native-task-sync')
  if (sync !== undefined)
    input.nativeTaskSync = booleanValue('native-task-sync', sync)
  const roles = stringOption(parsed, 'work-item-roles')
  if (roles !== undefined)
    input.workItemRoles = parseJsonOption('work-item-roles', roles)
  const rules = stringOption(parsed, 'execution-rules')
  if (rules !== undefined)
    input.executionRules = parseJsonOption('execution-rules', rules)
  return input as UpdateDevelopmentTrackingPolicyInput
}

export async function commandPolicy(
  args: string[],
  context: OperatorContext
): Promise<number> {
  const [sub, ...rest] = args
  if (sub === 'show') {
    return runOperator(context, rest, {}, async (api, parsed) => {
      const project = requirePositional(parsed, 0, 'project')
      const policy = unwrap(
        context.out,
        await api.projects.delivery.policy.retrieve(api.organizationId, project)
      )
      if (!policy) return 1
      emit(context.out, parsed, policy, [
        `${policy.projectId} [${policy.trackingMode}] plan=${policy.planPolicy}, nativeTaskSync=${policy.nativeTaskSync}, reports=${policy.reportPolicy}, verificationReuse=${policy.verificationReuse ?? 'allowed'}, executionRules=${policy.executionRules.length}`,
      ])
      return 0
    })
  }
  if (sub === 'set') {
    return runOperator(
      context,
      rest,
      SET_OPTIONS,
      async (api, parsed) => {
        const project = requirePositional(parsed, 0, 'project')
        const policy = unwrap(
          context.out,
          await api.projects.delivery.policy.update(
            api.organizationId,
            project,
            policyInputFrom(parsed)
          )
        )
        if (!policy) return 1
        emit(context.out, parsed, policy, [
          `${policy.projectId} development policy updated [${policy.trackingMode}] (verificationReuse=${policy.verificationReuse ?? 'allowed'}, executionRules=${policy.executionRules.length})`,
        ])
        return 0
      },
      (parsed) => {
        const project = requirePositional(parsed, 0, 'project')
        const input = policyInputFrom(parsed)
        const changes = Object.entries(input).map(
          ([field, value]) => `${field} → ${JSON.stringify(value)}`
        )
        if (changes.length === 0)
          throw new OperatorUsageError(
            'give at least one policy field to change'
          )
        return confirmGuard(
          parsed,
          context.out,
          `policy set ${project}`,
          changes
        )
      }
    )
  }
  context.out.log(POLICY_USAGE.join('\n'))
  return 2
}
