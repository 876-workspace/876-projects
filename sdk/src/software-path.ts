const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/u
const URL_SCHEME = /^[a-z][a-z0-9+.-]*:/iu
const DRIVE_LETTER = /^[a-z]:/iu

/** Normalize a repository-root-relative path without following symlinks. */
export function normalizeRepositoryPath(input: string): string {
  const path = input.normalize('NFC')
  if (
    path.length === 0 ||
    path.length > 1024 ||
    path.startsWith('/') ||
    path.includes('\\') ||
    CONTROL_CHARACTER.test(path) ||
    URL_SCHEME.test(path) ||
    DRIVE_LETTER.test(path)
  )
    throw new Error('Invalid repository-relative path')

  const segments = path.split('/')
  if (
    segments.some((segment) => !segment || segment === '.' || segment === '..')
  )
    throw new Error('Invalid repository-relative path')

  return path
}
