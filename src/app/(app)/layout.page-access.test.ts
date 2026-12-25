// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/*
 * The signed-in layout does not protect a page: React renders the page beside
 * it, and an in-app move does not run it again. So every page checks access.
 */

const APP = resolve(process.cwd(), 'src/app/(app)')

const CHECK =
  /await (requireProjectsContext|requireAppPermission|requireAppAccess|requireAppAccessManager)\(/

const ISSUE_PAGE = 'issues/[issueRef]/_components/issue-route-page.tsx'

/** Pages that leave the check to another file, with the file that does it. */
const CHECKED_BY: Readonly<Record<string, string>> = {
  'issues/[issueRef]/page.tsx': ISSUE_PAGE,
  'issues/[issueRef]/activity/page.tsx': ISSUE_PAGE,
  'issues/[issueRef]/discussion/page.tsx': ISSUE_PAGE,
  'issues/[issueRef]/files/page.tsx': ISSUE_PAGE,
  'issues/[issueRef]/runs/page.tsx': ISSUE_PAGE,
  'runs/ai-catalog/models/[key]/page.tsx':
    'runs/ai-catalog/models/[key]/model-detail-page.tsx',
  // Renders nothing; the list beside it is the layout's.
  'settings/users/(list)/page.tsx': 'settings/users/layout.tsx',
  // Old addresses that only redirect to the page that checks.
  'projects/[projectId]/discussions/page.tsx':
    'projects/[projectId]/posts/page.tsx',
  'projects/[projectId]/discussions/[discussionId]/page.tsx':
    'projects/[projectId]/posts/[postId]/page.tsx',
}

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return pages(full)
    return entry.name === 'page.tsx'
      ? [relative(APP, full).split('\\').join('/')]
      : []
  })
}

/** Whether a file checks access while it renders, not only for its title. */
function checks(file: string): boolean {
  const source = readFileSync(join(APP, file), 'utf8')
  return CHECK.test(
    source.replace(/function generateMetadata\b[\s\S]*?\n\}\n/g, '')
  )
}

describe('signed-in pages', () => {
  it('each check access, themselves or through the file named for them', () => {
    const unchecked = pages(APP).filter((page) => {
      const checker = CHECKED_BY[page] ?? page
      return !existsSync(join(APP, checker)) || !checks(checker)
    })
    expect(unchecked).toEqual([])
  })

  it('has no entry for a page that is gone or checks for itself', () => {
    const stale = Object.keys(CHECKED_BY).filter(
      (page) => !existsSync(join(APP, page)) || checks(page)
    )
    expect(stale).toEqual([])
  })
})
