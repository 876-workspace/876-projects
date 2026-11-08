export function hostedEntry(
  name: string,
  env?: Record<string, string | undefined>,
  cwd?: string
): string | undefined
export const HOSTED_COMPOSE_SPECIFIER: RegExp
export function isHostedComposeImport(
  specifier: string,
  importer?: string
): boolean
export const EXTENSIONS_MANIFEST_SPECIFIER: RegExp
export function isExtensionsManifestImport(
  specifier: string,
  importer?: string
): boolean
