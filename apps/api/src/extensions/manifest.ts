import type { ApiExtensions } from './types.js'

/**
 * Community API extension manifest: every slot is empty, so no extra route,
 * job or guidance source exists. Nothing is substituted or
 * loaded at runtime; extra features ship in this repository.
 */
export const apiExtensions: ApiExtensions = {
  apiRouters: [],
  publicRouters: [],
  guidanceSources: [],
  jobs: [],
  preferenceDefinitions: [],
}
