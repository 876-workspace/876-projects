import {
  PAGE_BACKGROUND_DARK,
  PAGE_BACKGROUND_LIGHT,
  PAGE_BACKGROUND_STORAGE_KEY,
} from '../lib/page-background.js'
import { THEME_STORAGE_KEY } from '../lib/theme-storage.js'

/**
 * The blocking script that applies the stored theme before first paint.
 *
 * A signed-in person's saved mode, remembered on this device, wins over the
 * logged-out choice. It also paints the background that theme saved, and sets
 * the `theme-color` tag (the phone's status bar) whenever what it paints differs
 * from what the system preference would give.
 *
 * Render it inside the document `<head>` of an app's root layout, above
 * `<body>`. It must run before the browser paints, otherwise a dark-theme
 * visitor sees a flash of the light theme on every hard load — which is why
 * this is a plain inline script and not an effect.
 *
 * It is deliberately separate from `ThemeProvider`: a `<script>` rendered by a
 * client component is never executed on the client, and React warns about it
 * in development. Emitting it from the server layout's `<head>` avoids both.
 *
 * ## The development warning is expected — do not "fix" it
 *
 * React logs "Encountered a script tag while rendering React component" when it
 * *mounts* this element on the client rather than hydrating it, which happens
 * on a Fast Refresh re-render. The warning lives only in
 * `react-dom-client.development.js`, so it never reaches production, and the
 * script has already run from the server HTML by then — which is the only run
 * that matters.
 *
 * Two escapes look tempting and are both worse:
 *
 * - A non-executable `type` silences the warning (React exempts data blocks)
 *   but is, by definition, a script that no longer runs.
 * - `next/script` with `strategy="beforeInteractive"` does **not** help. It
 *   renders the same raw inline `<script>` through React, so the warning is
 *   identical, and it replaces the body with a `self.__next_s.push(...)` queue
 *   drained by the Next.js runtime — which is after first paint, so every
 *   dark-theme visitor gets the flash this component exists to prevent.
 *
 * Verified against next@16.3.1 (`dist/client/script.js`) and its bundled
 * react-dom.
 */
export function ThemeScript({ nonce }: { nonce?: string }) {
  return (
    <script
      nonce={nonce}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: themeScriptSource(THEME_STORAGE_KEY) }}
    />
  )
}

/**
 * Kept as a string rather than a serialized function so the emitted source is
 * exactly what is reviewed here — a bundler minifying an inlined function body
 * could otherwise change what runs before paint.
 *
 * The signed-in record has its own `try`: a bad value must not stop the theme
 * class from being applied.
 */
function themeScriptSource(storageKey: string): string {
  const light = JSON.stringify(PAGE_BACKGROUND_LIGHT)
  const dark = JSON.stringify(PAGE_BACKGROUND_DARK)
  return (
    '(function(){try{' +
    `var t=localStorage.getItem(${JSON.stringify(storageKey)});` +
    'if(t!=="light"&&t!=="dark")t=null;' +
    'var s=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";' +
    'var p=null;try{' +
    `var j=JSON.parse(localStorage.getItem(${JSON.stringify(PAGE_BACKGROUND_STORAGE_KEY)}));` +
    'var h=/^#[0-9a-f]{6}$/i;' +
    'if(j&&h.test(j.light)&&h.test(j.dark))p=j;' +
    'if(j&&(j.mode==="light"||j.mode==="dark"))t=j.mode;' +
    'else if(j&&j.mode==="system")t=null' +
    '}catch(n){}' +
    'var r=t||s;var e=document.documentElement;' +
    'e.classList.remove("light","dark");e.classList.add(r);e.style.colorScheme=r;' +
    'if(p)e.style.background=p[r];' +
    `var c=p?p[r]:r==="dark"?${dark}:${light};` +
    `if(c!==(s==="dark"?${dark}:${light})){` +
    'var m=document.querySelectorAll(\'meta[name="theme-color"]\');' +
    // The viewport's tags may not be parsed yet; the first in the head wins.
    'if(!m.length){var a=document.createElement("meta");a.name="theme-color";' +
    'document.head.insertBefore(a,document.head.firstChild);m=[a]}' +
    'for(var i=0;i<m.length;i++)m[i].setAttribute("content",c)' +
    '}' +
    '}catch(n){}})()'
  )
}
