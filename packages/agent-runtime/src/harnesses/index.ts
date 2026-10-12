import type { HostEnvironment } from '../env.js'
import type { HarnessDetection } from '../harness.js'
import { HARNESS_ADAPTERS } from './adapters.js'

export async function discoverHarnesses(
  env: HostEnvironment
): Promise<HarnessDetection[]> {
  return Promise.all(HARNESS_ADAPTERS.map((adapter) => adapter.detect(env)))
}
