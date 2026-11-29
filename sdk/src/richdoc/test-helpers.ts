import type { RichDocRichText } from './index.js'

let counter = 0

export function testId(prefix = 'blk_test'): string {
  counter += 1
  return `${prefix}_${counter}`
}

export function richText(value: string): RichDocRichText {
  return [{ type: 'text', text: value }]
}

export function testBlock(
  type: string,
  data: unknown,
  id: string = testId()
): Record<string, unknown> {
  return { id, type, data }
}

export function testDoc(blocks: unknown[]): Record<string, unknown> {
  return { schema: '876.richdoc', version: 1, blocks }
}

export function bulletItem(
  text: string,
  children: unknown[] = []
): Record<string, unknown> {
  return { id: testId('blk_item'), content: richText(text), children }
}

export function checklistItem(
  text: string,
  checked = false,
  children: unknown[] = []
): Record<string, unknown> {
  return {
    id: testId('blk_item'),
    content: richText(text),
    checked,
    children,
  }
}
