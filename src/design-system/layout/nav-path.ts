/**
 * Active-path matching for Projects navigation. `/` matches exactly; every
 * other href matches itself and anything beneath it.
 */
export function isActiveProjectsPath(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/'

  return pathname === href || pathname.startsWith(`${href}/`)
}
