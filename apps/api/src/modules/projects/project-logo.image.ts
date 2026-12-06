import { SaxesParser } from 'saxes'
import {
  PROJECT_LOGO_MAX_BYTES,
  type ProjectLogoUpload,
} from '@876/projects/project-identity'

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'
const SVG_ELEMENTS = new Set([
  'svg',
  'g',
  'defs',
  'symbol',
  'use',
  'title',
  'desc',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polygon',
  'polyline',
  'linearGradient',
  'radialGradient',
  'stop',
  'clipPath',
  'mask',
  'pattern',
  'text',
  'tspan',
  'textPath',
])

function isStaticSvg(bytes: Buffer): boolean {
  const parser = new SaxesParser({ xmlns: true })
  const reject = () => {
    throw new Error('Unsupported SVG content')
  }
  let root = true
  parser.on('doctype', reject)
  parser.on('processinginstruction', reject)
  parser.on('xmldecl', ({ encoding }) => {
    if (encoding && encoding.toLowerCase() !== 'utf-8') reject()
  })
  parser.on('opentag', (tag) => {
    if (tag.uri !== SVG_NAMESPACE || !SVG_ELEMENTS.has(tag.local)) reject()
    if (root && tag.local !== 'svg') reject()
    root = false
    for (const attr of Object.values(tag.attributes)) {
      if (attr.uri === 'http://www.w3.org/2000/xmlns/') continue
      if (/^on/i.test(attr.local) || attr.name === 'xml:base') reject()
      if (attr.local === 'href' && !attr.value.startsWith('#')) reject()
    }
  })
  try {
    parser
      .write(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
      .close()
    return !root
  } catch {
    return false
  }
}

export function decodeProjectLogo(logo: ProjectLogoUpload) {
  const bytes = Buffer.from(logo.base64, 'base64')
  if (bytes.length > PROJECT_LOGO_MAX_BYTES)
    return { error: 'Project logos must be 256 KB or smaller.' }

  switch (logo.contentType) {
    case 'image/png':
      if (
        bytes.length >= 33 &&
        bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) &&
        bytes.readUInt32BE(8) === 13 &&
        bytes.toString('ascii', 12, 16) === 'IHDR'
      )
        return { bytes, fileName: 'logo.png' }
      break
    case 'image/webp':
      if (
        bytes.length >= 20 &&
        bytes.toString('ascii', 0, 4) === 'RIFF' &&
        bytes.readUInt32LE(4) === bytes.length - 8 &&
        bytes.toString('ascii', 8, 12) === 'WEBP' &&
        ['VP8 ', 'VP8L', 'VP8X'].includes(bytes.toString('ascii', 12, 16))
      )
        return { bytes, fileName: 'logo.webp' }
      break
    case 'image/svg+xml':
      return isStaticSvg(bytes)
        ? { bytes, fileName: 'logo.svg' }
        : {
            error:
              'Choose a static SVG with no scripts or external references.',
          }
  }
  return { error: 'The image bytes do not match the selected file type.' }
}
