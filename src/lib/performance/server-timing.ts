import 'server-only'

import { workAsyncStorage } from 'next/dist/server/app-render/work-async-storage.external'
import { after } from 'next/server'

export type ServerStep =
  | 'session'
  | 'account'
  | 'memberships'
  | 'subscription'
  | 'app-membership'
  | 'modules'
  | 'features'
  | 'frame'

/** A request with a step at or past this is always logged. */
const SLOW_STEP_MS = 1_000

/** Share of other production requests that are logged. */
const SAMPLE_RATE = 0.1

type Steps = Partial<Record<ServerStep, number>>

/**
 * The steps of each request in flight. Keyed by Next's per-request store, not
 * React's `cache()`, which holds nothing in route handlers: they would log one
 * line per step.
 */
const requests = new WeakMap<object, Steps>()

/**
 * Times one named server step. Logs a structured line; never throws and never
 * changes the result.
 *
 * One line per request holds every step, in milliseconds, written after the
 * response: a streamed page can no longer add headers. A step that runs twice
 * is summed. The line carries the route pattern and step names only.
 */
export async function timed<T>(
  step: ServerStep,
  run: () => Promise<T>
): Promise<T> {
  const steps = requestSteps()
  if (!steps) return run()

  const startedAt = performance.now()
  try {
    return await run()
  } finally {
    steps[step] = (steps[step] ?? 0) + Math.round(performance.now() - startedAt)
  }
}

/** This request's steps, or null outside a request that can log them. */
function requestSteps(): Steps | null {
  try {
    const request = workAsyncStorage.getStore()
    if (!request) return null

    const known = requests.get(request)
    if (known) return known

    const steps: Steps = {}
    const { route } = request
    after(() => logSteps(route, steps))
    requests.set(request, steps)
    return steps
  } catch {
    return null
  }
}

function logSteps(route: string, steps: Steps): void {
  const slow = Object.values(steps).some((ms) => ms >= SLOW_STEP_MS)
  if (
    !slow &&
    process.env.NODE_ENV === 'production' &&
    Math.random() >= SAMPLE_RATE
  )
    return

  console.info(JSON.stringify({ type: 'server-steps', route, steps }))
}
