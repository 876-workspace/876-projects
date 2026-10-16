import { validateConfig } from './config'
import { createProjectsOperatorClient } from './server'
import { resolveDelegationPrincipal } from './principal'
import { runtimeGuidanceHook, runtimeHookOutput } from './runtime-guidance-hook'
import { RUNTIME_INVARIANT } from './tracking-reminders'

let observedEvent: string | null = null
const allowedEvents = [
  'SessionStart',
  'PostToolUse',
  'PostToolUseFailure',
  'PreCompact',
  'PostCompact',
  'SubagentStart',
  'SubagentStop',
  'Stop',
  'SessionEnd',
]

async function main() {
  const [command, harness] = process.argv.slice(2)
  if (
    command !== 'hook' ||
    (harness !== 'codex-cli' && harness !== 'claude-code')
  )
    throw new Error('unsupported-guidance-hook')
  let text = ''
  for await (const chunk of process.stdin) {
    text += String(chunk)
    if (Buffer.byteLength(text) > 1024 * 1024)
      throw new Error('hook-input-too-large')
  }
  const payload: unknown = JSON.parse(text)
  if (
    payload &&
    typeof payload === 'object' &&
    'hook_event_name' in payload &&
    typeof payload.hook_event_name === 'string' &&
    allowedEvents.includes(payload.hook_event_name)
  )
    observedEvent = payload.hook_event_name
  const config = validateConfig(process.env)
  const client = createProjectsOperatorClient(config)
  if (config.delegationToken)
    config.principal =
      (await resolveDelegationPrincipal(client, config)) ?? undefined
  const executionId =
    config.principal?.grant.executionId ?? process.env.PROJECTS_EXECUTION_ID
  const externalSessionId = process.env.PROJECTS_EXTERNAL_SESSION_ID
  if (!executionId || !externalSessionId) {
    if (config.guidanceMode !== 'shadow') {
      const event = observedEvent
      if (event && ['SessionStart', 'PostToolUse', 'Stop'].includes(event))
        process.stdout.write(
          JSON.stringify(
            runtimeHookOutput(
              harness,
              event,
              '876 Projects: restore the existing assignment, bind this native session/Execution and maintain semantic Tasks. Runtime presence is observed out of band; do not create heartbeat or lease traffic.',
              false
            )
          )
        )
    }
    return
  }
  const output = await runtimeGuidanceHook(client, config, harness, payload, {
    executionId,
    externalSessionId,
  })
  process.stdout.write(JSON.stringify(output))
}
// No raw payload or exception details: hooks must never expose prompts, credentials or reasoning.
void main().catch(() => {
  const harness = process.argv[3]
  if (observedEvent && (harness === 'codex-cli' || harness === 'claude-code'))
    process.stdout.write(
      JSON.stringify(
        runtimeHookOutput(
          harness,
          observedEvent,
          `${RUNTIME_INVARIANT}\nGUIDANCE_NOT_RESOLVED: Preserve known IDs and repair tracking. Live presence loss requires repair before continuing work.`,
          process.env.PROJECTS_GUIDANCE_MODE !== 'canary'
        )
      )
    )
  process.stderr.write(
    '[876 Projects Runtime Guidance] GUIDANCE_NOT_RESOLVED: hook unavailable; preserve assignment and repair tracking.\n'
  )
})
