import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const PHONE_CSS = readFileSync(
  resolve(process.cwd(), 'src/design-system/theme/phone.css'),
  'utf8'
).replace(/\/\*[\s\S]*?\*\//g, '')

function findRule(selector: string): { index: number; body: string } | null {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(`(^|[}\\s])${escaped}\\s*\\{([^}]*)\\}`, 'm').exec(
    PHONE_CSS
  )
  if (!match) return null
  return { index: match.index, body: match[2]! }
}

function declarations(body: string): Map<string, string> {
  const map = new Map<string, string>()
  for (const part of body.split(';')) {
    const trimmed = part.trim()
    if (!trimmed) continue
    const colon = trimmed.indexOf(':')
    if (colon === -1) continue
    map.set(trimmed.slice(0, colon).trim(), trimmed.slice(colon + 1).trim())
  }
  return map
}

describe('phone.css DataTable phone row lead links', () => {
  it('stretches the primary lead link over the row while keeping paragraph links local and tappable', () => {
    const rowOverlay = findRule('.ds-mrow-lead a::after')
    const paragraphLink = findRule('.ds-mrow-lead p a')
    const paragraphOverlay = findRule('.ds-mrow-lead p a::after')

    expect(rowOverlay).not.toBeNull()
    expect(paragraphLink).not.toBeNull()
    expect(paragraphOverlay).not.toBeNull()

    const rowOverlayDecls = declarations(rowOverlay!.body)
    expect(rowOverlayDecls.get('content')).toBe("''")
    expect(rowOverlayDecls.get('position')).toBe('absolute')
    expect(rowOverlayDecls.get('inset')).toBe('0')

    const paragraphOverlayDecls = declarations(paragraphOverlay!.body)
    expect(paragraphOverlayDecls.get('content')).toBe('none')
    expect(paragraphOverlay!.index).toBeGreaterThan(rowOverlay!.index)

    const paragraphLinkDecls = declarations(paragraphLink!.body)
    expect(paragraphLinkDecls.get('position')).toBe('relative')
    expect(Number(paragraphLinkDecls.get('z-index'))).toBeGreaterThan(0)
  })
})
