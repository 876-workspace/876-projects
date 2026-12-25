import { SIZE_BREAKPOINTS } from './breakpoints'
import { ENV_PERF_COOKIE, ENV_SIZE_COOKIE, PERF_TIERS_ENABLED } from './types'

/**
 * Sets `data-size`, `data-input`, `data-display` and `data-perf` on `<html>`
 * before first paint and refreshes the size cookie the server reads (D03).
 *
 * Render it in the root layout's `<head>` beside `ThemeScript`: it uses the
 * same inline-script mechanism, so the existing page CSP already allows it,
 * and the same development warning on Fast Refresh applies (see
 * `ThemeScript`). The source is a literal string so what runs before paint is
 * exactly what is reviewed here.
 */
export function EnvironmentScript({ nonce }: { nonce?: string }) {
  return (
    <script
      nonce={nonce}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: environmentScriptSource() }}
    />
  )
}

export function environmentScriptSource(): string {
  const medium = SIZE_BREAKPOINTS.medium
  const expanded = SIZE_BREAKPOINTS.expanded
  const perfCookie = new RegExp(`(?:^|; )${ENV_PERF_COOKIE}=(lite|full)(?:;|$)`)
  return (
    '(function(){try{' +
    'var d=document.documentElement,n=navigator,w=window.innerWidth;' +
    `var s=w<${medium}?"compact":w<${expanded}?"medium":"expanded";` +
    'var m=function(q){return !!(window.matchMedia&&window.matchMedia(q).matches)};' +
    'd.setAttribute("data-size",s);' +
    'd.setAttribute("data-input",m("(pointer: coarse)")?"touch":"pointer");' +
    'd.setAttribute("data-display",m("(display-mode: standalone)")||n.standalone===true?"standalone":"browser");' +
    (PERF_TIERS_ENABLED
      ? `var p=${perfCookie.toString()}.exec(document.cookie),c=n.connection;` +
        'var l=p?p[1]==="lite":!!(c&&c.saveData)||(typeof n.deviceMemory==="number"&&n.deviceMemory<=4);' +
        'd.setAttribute("data-perf",l?"lite":"full");'
      : 'd.setAttribute("data-perf","full");' +
        `document.cookie="${ENV_PERF_COOKIE}=; path=/; max-age=0; samesite=lax";`) +
    `document.cookie="${ENV_SIZE_COOKIE}="+s+"; path=/; max-age=31536000; samesite=lax"` +
    '}catch(e){}})()'
  )
}
