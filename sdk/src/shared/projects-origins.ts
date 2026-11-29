export const DEFAULT_PROJECTS_API_ORIGIN = 'http://localhost:4030'

const DEFAULT_PROJECTS_WEB_ORIGIN = 'http://localhost:3008'

type Environment = Record<string, string | undefined>

export function projectsWebOrigin(env: Environment = {}): string {
  const configured =
    env.PROJECTS_PUBLIC_URL?.trim() ||
    env.PROJECTS_WEB_URL?.trim() ||
    env.NEXT_PUBLIC_PROJECTS_URL?.trim()
  return (configured || DEFAULT_PROJECTS_WEB_ORIGIN).replace(/\/+$/, '')
}
