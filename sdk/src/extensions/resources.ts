import type { Runtime } from '../runtime.js'

/**
 * Private resources that a hosted distribution adds to the SDK client.
 *
 * Community registers none, so `client.extensions` is an empty object. A
 * distribution declares its resources by augmenting this interface and calls
 * {@link registerExtensionResources} from the entry module it compiles in at
 * build time. Nothing is discovered or loaded at runtime.
 *
 * ```ts
 * declare module '@876/projects/extensions' {
 *   interface ProjectsExtensionResources { widgets: WidgetsResource }
 * }
 * registerExtensionResources({ widgets: createWidgetsResource })
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ProjectsExtensionResources {}

export type ExtensionResourceFactory = (runtime: Runtime) => unknown

const RESOURCE_NAME = /^[a-z][A-Za-z0-9]{1,39}$/
const factories = new Map<string, ExtensionResourceFactory>()

/** Registers resource factories. A name can be registered once. */
export function registerExtensionResources(
  resources: Readonly<Record<string, ExtensionResourceFactory>>
): void {
  for (const [name, factory] of Object.entries(resources)) {
    if (!RESOURCE_NAME.test(name))
      throw new Error(
        `Extension SDK resource name "${name}" must match ${RESOURCE_NAME}.`
      )
    if (factories.has(name))
      throw new Error(`Extension SDK resource "${name}" is already registered.`)
    factories.set(name, factory)
  }
}

/** Builds every registered resource for one client runtime. */
export function buildExtensionResources(
  runtime: Runtime
): ProjectsExtensionResources {
  return Object.fromEntries(
    [...factories].map(([name, factory]) => [name, factory(runtime)])
  ) as unknown as ProjectsExtensionResources
}

export function resetExtensionResourcesForTests(): void {
  factories.clear()
}
