/**
 * The phone top bar's configurations (D08), from the top bar survey
 * (`plans/adaptive-console/research/phone-top-bar-survey.md` §2). A page picks
 * one by name with `<PageChrome config>`; it never positions chrome itself.
 */
export type TopBarConfig = {
  /** `parent`: the declared back, else the route's parent from the resolver. */
  back: 'none' | 'parent'
  /** `after-scroll`: the title capsule appears once the large title is gone. */
  title: 'after-scroll' | 'off' | 'none'
  /** Shows the page's actions (the Phase 3 registry). */
  actions: boolean
  /** Shows the status slot when the page provides one. */
  status: boolean
  /** The page draws a large title under the bar. */
  largeTitle: boolean
}

export const TOP_BAR_CONFIGS = {
  // 8: /users, /orgs, /requests, /apps, /sessions …
  'root-list': {
    back: 'none',
    title: 'after-scroll',
    actions: true,
    status: true,
    largeTitle: true,
  },
  // 7: /, /statistics, /security (Home: title 'off')
  'root-page': {
    back: 'none',
    title: 'after-scroll',
    actions: false,
    status: true,
    largeTitle: true,
  },
  // 58: /billing/operations, /widgets, /settings/users, workspace lists
  'pushed-list': {
    back: 'parent',
    title: 'after-scroll',
    actions: true,
    status: true,
    largeTitle: true,
  },
  // 38: /settings, /billing, /storage
  'pushed-page': {
    back: 'parent',
    title: 'after-scroll',
    actions: false,
    status: false,
    largeTitle: true,
  },
  // 122: the hero is the title (Phase 6); the capsule shows the name once the
  // hero scrolls away.
  record: {
    back: 'parent',
    title: 'after-scroll',
    actions: true,
    status: false,
    largeTitle: false,
  },
  // 32: Save and Cancel stay in the form.
  form: {
    back: 'parent',
    title: 'after-scroll',
    actions: false,
    status: false,
    largeTitle: true,
  },
  // 6: redirects
  none: {
    back: 'none',
    title: 'none',
    actions: false,
    status: false,
    largeTitle: false,
  },
} as const satisfies Record<string, TopBarConfig>

export type TopBarConfigName = keyof typeof TOP_BAR_CONFIGS

/** Where a back button goes and what it is called ("Back to {label}"). */
export type TopBarBack = { href: string; label: string }

/**
 * Whether the page column reserves the bar's row before scroll: only when the
 * bar shows something there (back, actions, or a title that never waits for
 * scroll). Otherwise the large title starts just under the status bar.
 */
export function reservesTopBarRow(config: TopBarConfig): boolean {
  return config.back !== 'none' || config.actions
}
