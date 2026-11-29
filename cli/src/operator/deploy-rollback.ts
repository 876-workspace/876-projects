import {
  confirmGuard,
  parseOptions,
  OperatorUsageError,
  type OperatorOut,
} from './shared.js'

/**
 * `eight76 deploy rollback` itself lives in `../deploy.ts` and calls the same
 * SDK release-unit rollback the legacy `deployment_rollback` tool called. This
 * adds the `--yes` guard in front of it: without `--yes` it prints the change
 * and returns 2; otherwise it returns null and the command proceeds.
 */
export function guardDeployRollback(
  args: string[],
  out: OperatorOut
): number | null {
  const rest = args.slice(1)
  const valueFlags = ['--env', '--to', '--reason', '--project']
  const unit = positional(rest, valueFlags)
  const value = (flag: string) => {
    const at = rest.indexOf(flag)
    return at >= 0 ? rest[at + 1] : undefined
  }
  // Incomplete arguments fall through to the command's own usage line.
  if (!unit || !value('--env') || !value('--reason')) return null
  try {
    return confirmGuard(
      parseOptions(
        rest.filter((a) => a === '--yes'),
        { yes: { type: 'boolean' } }
      ),
      out,
      `deploy rollback ${unit}`,
      [
        `${value('--env')} rolls back to ${value('--to') ?? 'the previous released version'} by redeploying that release's artifact`,
        `reason: ${value('--reason')}`,
        ...(rest.includes('--withdraw')
          ? ['the rolled-back release is withdrawn']
          : []),
      ]
    )
  } catch (error) {
    if (error instanceof OperatorUsageError) return null
    throw error
  }
}

function positional(args: string[], valueFlags: string[]): string | undefined {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]!
    if (valueFlags.includes(arg)) i += 1
    else if (!arg.startsWith('-')) return arg
  }
  return undefined
}
