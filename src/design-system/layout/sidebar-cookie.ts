/**
 * Where Console remembers whether the sidebar is expanded. It is Console's own
 * cookie rather than the shared provider's `sidebar_state`, so a stale
 * collapsed value from before the redesign cannot leave anyone on the rail.
 */
export const CONSOLE_SIDEBAR_COOKIE = 'console_sidebar'

export const CONSOLE_SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 365
