/** The only database address the API and the catalog sync read. */
export const DATABASE_URL_NAME = 'PROJECTS_DATABASE_URL'

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/
const SSL_MODES = new Set([
  'disable',
  'allow',
  'prefer',
  'require',
  'verify-ca',
  'verify-full',
  'no-verify',
])

export type DatabasePoolConfig = {
  connectionString: string
  schema?: string
  options?: string
}

function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  return (
    host === '' ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1'
  )
}

/**
 * What is missing or wrong with the database address. The messages name
 * PROJECTS_DATABASE_URL and never include the address.
 */
export function databaseProblems(url: string | undefined): string[] {
  if (!url || !url.trim()) return [`${DATABASE_URL_NAME} is not configured.`]
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return [`${DATABASE_URL_NAME} is not a valid database address.`]
  }
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:')
    return [`${DATABASE_URL_NAME} must be a postgres address.`]

  const problems: string[] = []
  const schema = parsed.searchParams.get('schema')
  const sslmode = parsed.searchParams.get('sslmode')
  if (schema !== null && !IDENTIFIER.test(schema))
    problems.push(`${DATABASE_URL_NAME} schema is not a valid identifier.`)
  if (sslmode !== null && !SSL_MODES.has(sslmode))
    problems.push(`${DATABASE_URL_NAME} sslmode is not a recognized mode.`)
  if (sslmode === 'verify-ca' && !parsed.searchParams.get('sslrootcert'))
    problems.push(`${DATABASE_URL_NAME} sslmode verify-ca needs sslrootcert.`)
  if (!isLocalHost(parsed.hostname)) {
    if (schema === null)
      problems.push(`${DATABASE_URL_NAME} is missing schema.`)
    if (sslmode === null)
      problems.push(`${DATABASE_URL_NAME} is missing sslmode.`)
  }
  return problems
}

/**
 * Schema and TLS for a pg pool. `sslmode=require` and `prefer` are libpq
 * modes: without `uselibpqcompat=true`, current pg treats them as verify-full.
 */
export function databasePoolConfig(
  connectionString: string
): DatabasePoolConfig {
  const url = new URL(connectionString)
  const schemaParam = url.searchParams.get('schema')
  const schema =
    schemaParam && IDENTIFIER.test(schemaParam) ? schemaParam : undefined
  const sslmode = url.searchParams.get('sslmode')
  const needsLibpq =
    (sslmode === 'prefer' ||
      sslmode === 'require' ||
      sslmode === 'verify-ca') &&
    !url.searchParams.has('uselibpqcompat') &&
    (sslmode !== 'verify-ca' || url.searchParams.has('sslrootcert'))
  const joiner = connectionString.includes('?') ? '&' : '?'
  return {
    connectionString: needsLibpq
      ? `${connectionString}${joiner}uselibpqcompat=true`
      : connectionString,
    ...(schema ? { schema, options: `-c search_path=${schema}` } : {}),
  }
}
