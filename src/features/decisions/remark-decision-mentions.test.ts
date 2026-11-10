import { describe, expect, it } from 'vitest'
import { remarkDecisionMentions } from './remark-decision-mentions'

type Node = {
  type: string
  value?: string
  url?: string
  children?: Node[]
}

function run(children: Node[]): Node {
  const tree: Node = { type: 'root', children }
  remarkDecisionMentions()(tree)
  return tree
}

describe('remarkDecisionMentions', () => {
  it('turns the three mention forms into decision links', () => {
    const tree = run([
      {
        type: 'paragraph',
        children: [
          {
            type: 'text',
            value:
              'See [[decision:D08]], [[decision:8]] and [[decision:PLAN/D08]].',
          },
        ],
      },
    ])
    const links = tree.children![0].children!.filter((n) => n.type === 'link')
    expect(links.map((n) => n.url)).toEqual([
      'decision:/8',
      'decision:/8',
      'decision:PLAN/8',
    ])
    expect(links.map((n) => n.children![0].value)).toEqual([
      'D08',
      '8',
      'PLAN/D08',
    ])
  })

  it('leaves code and inline code untouched', () => {
    const tree = run([
      { type: 'code', value: '[[decision:D08]]' },
      {
        type: 'paragraph',
        children: [{ type: 'inlineCode', value: '[[decision:D08]]' }],
      },
    ])
    expect(tree.children![0].value).toBe('[[decision:D08]]')
    expect(tree.children![1].children![0].type).toBe('inlineCode')
  })
})
