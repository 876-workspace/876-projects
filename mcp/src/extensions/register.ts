import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { assertExtensionModuleKey } from '@876/projects/extensions'
import type { Config } from '../config.js'
import { withToolErrorBoundary } from '../format.js'
import {
  customersChangeControlToolPack,
  documentRegisterToolPack,
} from '../customers-tools.js'
import { deliveryLibraryToolPack } from '../delivery-library-tools.js'
import { mcpExtensions } from './manifest.js'
import type { McpExtensions } from './types.js'

const builtInToolPacks = [
  customersChangeControlToolPack,
  documentRegisterToolPack,
  deliveryLibraryToolPack,
]

/** Registers additional tool packs from the distribution manifest. */
export function registerExtensionToolPacks(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config,
  extensions: McpExtensions = {
    toolPacks: [
      ...builtInToolPacks,
      ...mcpExtensions.toolPacks.filter(
        (pack) =>
          !builtInToolPacks.some((builtInPack) => builtInPack.id === pack.id)
      ),
    ],
  }
): void {
  const seen = new Set<string>()
  for (const pack of extensions.toolPacks) {
    assertExtensionModuleKey(pack.id, 'toolPacks')
    if (seen.has(pack.id))
      throw new Error(`Extension tool pack "${pack.id}" is duplicated.`)
    seen.add(pack.id)
    pack.register(server, { client, config, withToolErrorBoundary })
  }
}
