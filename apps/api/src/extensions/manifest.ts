import type { ApiExtensions } from './types.js'

/**
 * Community API extension manifest: every slot is empty, so no extra route,
 * job or guidance source exists. A hosted distribution replaces this module
 * at build time and in development by pointing `PROJECTS_API_EXTENSIONS_ENTRY`
 * at a private module that exports the same `apiExtensions` shape. No private
 * module is referenced by source, and nothing is loaded at runtime.
 */
export const apiExtensions: ApiExtensions = {
  apiRouters: [],
  publicRouters: [],
  guidanceSources: [],
  jobs: [],
  preferenceDefinitions: [],
}
