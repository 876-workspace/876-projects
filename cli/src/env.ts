/**
 * Injectable host environment. Production code builds this from
 * process.env/process.platform; tests point it at fixture directories so no
 * test ever touches the real home directory or PATH.
 */
export interface HostEnvironment {
  homeDir: string
  pathDirs: string[]
  platform: NodeJS.Platform
  pathSeparator: string
  pathExt?: string
}

export function hostEnvironmentFromProcess(
  env: Record<string, string | undefined> = process.env,
  platform: NodeJS.Platform = process.platform
): HostEnvironment {
  const homeDir =
    env.HOME ?? env.USERPROFILE ?? (platform === 'win32' ? 'C:\\' : '/')
  const rawPath = env.PATH ?? env.Path ?? ''
  const pathSeparator = platform === 'win32' ? ';' : ':'
  return {
    homeDir,
    pathDirs: rawPath
      .split(pathSeparator)
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0),
    platform,
    pathSeparator,
    ...(platform === 'win32' ? { pathExt: env.PATHEXT ?? env.PathExt } : {}),
  }
}
