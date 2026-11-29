import { z } from 'zod'

/** Public target is ref; preserve existing external clients through the v1 MCP surface. */
export function normalizeIssueTarget(input: unknown, target: 'issue' | 'ref') {
  if (!input || typeof input !== 'object') return input
  const record = input as Record<string, unknown>
  const { ref, issue, issueId, ...rest } = record
  const value = ref ?? issue ?? issueId
  return value === undefined ? rest : { ...rest, [target]: value }
}

export function issueTargetDefinition(name: string, definition: unknown) {
  if (
    name === 'issue_dependency.create' ||
    !/^(issue[._]|run_task\.|run\.|acceptance_criteria\.)/.test(name) ||
    !definition ||
    typeof definition !== 'object' ||
    !('inputSchema' in definition) ||
    !(definition.inputSchema instanceof z.ZodObject)
  )
    return { definition, target: null }
  const original = definition.inputSchema
  const target =
    'issue' in original.shape ? 'issue' : 'ref' in original.shape ? 'ref' : null
  if (!target) return { definition, target: null }
  const alias = z.string().trim().min(1).max(200).optional()
  const inputSchema = z
    .strictObject({
      ...original.shape,
      ref: alias.describe(
        'Canonical Issue target: human-readable key or iss_ ID.'
      ),
      issue: alias.describe(
        'Deprecated alias for ref; retained for v1 clients.'
      ),
      issueId: alias.describe(
        'Deprecated alias for ref; retained for v1 clients.'
      ),
    })
    .superRefine((input, context) => {
      if (
        [input.ref, input.issue, input.issueId].filter(
          (value) => value !== undefined
        ).length > 1
      ) {
        context.addIssue({
          code: 'custom',
          path: ['ref'],
          message: 'Provide one Issue target using ref.',
        })
        return
      }
      const parsed = original.safeParse(normalizeIssueTarget(input, target))
      if (!parsed.success)
        for (const issue of parsed.error.issues)
          context.addIssue({
            code: 'custom',
            path:
              issue.path[0] === target
                ? ['ref', ...issue.path.slice(1)]
                : issue.path,
            message: issue.message,
          })
    })
  return { definition: { ...definition, inputSchema }, target }
}
