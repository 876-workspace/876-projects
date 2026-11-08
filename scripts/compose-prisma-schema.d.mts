export type ComposedSchema = {
  schemaPath: string
  migrationsPath: string
  models: string[]
}
export function composePrismaSchema(paths: {
  schemaDir: string
  migrationsDir: string
  extensionsDir: string
  outDir: string
}): ComposedSchema
export function composeFromEnv(
  env?: Record<string, string | undefined>,
  cwd?: string
): ComposedSchema | undefined
export function declarations(source: string): {
  names: Set<string>
  tables: Set<string>
  bodies: Map<string, string>
}
