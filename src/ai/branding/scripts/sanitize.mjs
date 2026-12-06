// Zero-dependency SVG validation for bundled brand assets. Rejects scripts,
// event handlers, foreign objects, embedded raster, external references, and
// malformed documents instead of silently committing untrusted markup.
const MAX_SVG_BYTES = 100_000

const DANGEROUS_TAGS = [
  'script',
  'foreignobject',
  'iframe',
  'embed',
  'object',
  'link',
  'meta',
  'style',
  'image',
  'audio',
  'video',
  'animate',
  'animatemotion',
  'animatetransform',
  'set',
]

const EXTERNAL_REF =
  /(?:href|xlink:href|src)\s*=\s*["']https?:|url\(\s*["']?https?:|@import|javascript:|vbscript:|data:/i

export function validateBrandSvg(input) {
  const text = Buffer.isBuffer(input) ? input.toString('utf8') : input
  if (typeof text !== 'string' || text.length === 0)
    return { ok: false, reason: 'empty document' }
  if (Buffer.byteLength(text, 'utf8') > MAX_SVG_BYTES)
    return { ok: false, reason: `exceeds ${MAX_SVG_BYTES} byte cap` }

  const lower = text.toLowerCase()
  if (lower.includes('<!doctype'))
    return { ok: false, reason: 'DOCTYPE declarations are not allowed' }
  if ((lower.match(/<svg[\s>]/g) ?? []).length !== 1)
    return { ok: false, reason: 'expected exactly one <svg> root' }
  if (!/<\/svg>\s*$/.test(text))
    return { ok: false, reason: 'missing closing </svg>' }
  if (!/<svg[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(text))
    return { ok: false, reason: 'missing SVG xmlns' }

  for (const tag of DANGEROUS_TAGS) {
    if (lower.includes(`<${tag}`))
      return { ok: false, reason: `disallowed <${tag}> element` }
  }
  if (/\son\w+\s*=/i.test(text))
    return { ok: false, reason: 'event handler attribute found' }
  if (EXTERNAL_REF.test(text))
    return {
      ok: false,
      reason: 'external or embedded resource reference found',
    }

  const normalized = `${text.replace(/\r\n?/g, '\n').trim()}\n`
  return { ok: true, svg: normalized }
}

export function svgColors(svg) {
  const fills = new Set()
  for (const match of svg.matchAll(/fill="([^"]+)"/gi)) fills.add(match[1])
  for (const match of svg.matchAll(/fill:\s*#([0-9a-f]{3,8})/gi))
    fills.add(`#${match[1]}`)
  return [...fills]
}

const MONO_SINGLETONS = new Set([
  'currentColor',
  '#000',
  '#000000',
  'black',
  'none',
])

export function looksMonochrome(svg) {
  const colors = svgColors(svg).filter((color) => !MONO_SINGLETONS.has(color))
  // SVG paths default to black when no fill or stroke is specified.
  const implicitBlack =
    svgColors(svg).length === 0 && !/\b(?:stroke|color)\s*[:=]/i.test(svg)
  return colors.length === 0 && (svgColors(svg).length > 0 || implicitBlack)
}
