/** Requests this Worker instance has received, counted on arrival. */
let served = 0

/**
 * The `Server-Timing` entry saying whether a request met a loaded Worker:
 * `cold` for the instance's first request, then `warm-<n>` for its nth.
 */
export function workerTiming(): string {
  served += 1
  return served === 1 ? 'worker;desc="cold"' : `worker;desc="warm-${served}"`
}

/**
 * Runs a Worker request and adds the Worker's state to its response. The body
 * is passed on unread, and a protocol upgrade (101) is returned as it came.
 */
export async function withWorkerTiming<T extends Response>(
  handle: () => T | Promise<T>
): Promise<T | Response> {
  const timing = workerTiming()
  const response = await handle()
  if (response.status === 101) return response

  // The handler's headers can be immutable.
  const timed = new Response(response.body, response)
  timed.headers.append('Server-Timing', timing)
  return timed
}
