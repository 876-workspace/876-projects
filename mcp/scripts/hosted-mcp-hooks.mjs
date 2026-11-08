import { pathToFileURL } from 'node:url'
import {
  hostedEntry,
  isExtensionsManifestImport,
} from '../../scripts/hosted-substitution-rule.mjs'

const target = hostedEntry('PROJECTS_MCP_EXTENSIONS_ENTRY')

export async function resolve(specifier, context, nextResolve) {
  if (target && isExtensionsManifestImport(specifier, context.parentURL ?? ''))
    return nextResolve(pathToFileURL(target).href, context)
  return nextResolve(specifier, context)
}
