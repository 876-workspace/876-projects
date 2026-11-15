import { docsPageHref } from '@/features/docs/docs-tree'

/** The Maintain page view for a Docs page key under a Project's Docs base path. */
export function maintainPageHref(base: string, pageKey: string): string {
  return docsPageHref(`${base}/maintain/pages`, pageKey)
}
