/**
 * The page background and colour scheme, inline so they do not wait for the
 * stylesheet. Render it in the root layout's `<head>`, before `ThemeScript`.
 *
 * The system preference applies until a theme class is on `<html>`, and the
 * class wins after that.
 */
export function FirstPaintStyle({
  light,
  dark,
  nonce,
}: {
  light: string
  dark: string
  nonce?: string
}) {
  const css =
    `html{background:${light};color-scheme:light}` +
    `@media (prefers-color-scheme:dark){html:not(.light){background:${dark};color-scheme:dark}}` +
    `html.dark{background:${dark};color-scheme:dark}` +
    `html.light{background:${light};color-scheme:light}`

  return <style nonce={nonce} dangerouslySetInnerHTML={{ __html: css }} />
}
