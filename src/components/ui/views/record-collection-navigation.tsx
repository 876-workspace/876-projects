'use client'

import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useRecordCollectionParams, withRecordCollectionParams } from '../lib/collection-state'

const CollectionScope = React.createContext<{ basePath: string; params: URLSearchParams } | null>(null)

export function RecordCollectionScope({ basePath, view, group, children }: {
  basePath: string
  view?: string
  group?: string | null
  children: React.ReactNode
}) {
  const params = useRecordCollectionParams(basePath, view, group)
  const scope = React.useMemo(() => ({ basePath, params }), [basePath, params])
  return <CollectionScope.Provider value={scope}>{children}</CollectionScope.Provider>
}

export function useScopedRecordHref() {
  const scope = React.useContext(CollectionScope)
  return React.useCallback((href: string) => {
    if (!scope) return href
    const [pathname] = href.split(/[?#]/)
    return pathname === scope.basePath || pathname?.startsWith(`${scope.basePath}/`)
      ? withRecordCollectionParams(href, scope.params, scope.basePath)
      : href
  }, [scope])
}

/** Keep context on in-collection detail links; leave cross-resource links alone. */
export const RecordCollectionLink = React.forwardRef<
  HTMLAnchorElement, React.ComponentProps<typeof Link>
>(function RecordCollectionLink({ href, ...props }, ref) {
  const hrefFor = useScopedRecordHref()
  return <Link {...props} ref={ref} href={typeof href === 'string' ? hrefFor(href) : href} />
})

/** Apply the same rule after a mutation or a custom row/navigation action. */
export function useRecordCollectionRouter(): ReturnType<typeof useRouter> {
  const router = useRouter()
  const hrefFor = useScopedRecordHref()
  return React.useMemo<ReturnType<typeof useRouter>>(() => ({
    ...router,
    push: (href, options) => (options ? router.push(hrefFor(href), options) : router.push(hrefFor(href))),
    replace: (href, options) => (options ? router.replace(hrefFor(href), options) : router.replace(hrefFor(href))),
  }), [hrefFor, router])
}
