import { describe, expect, it } from 'vitest'

import { richDocMentionedUserIds } from './index.js'
import { richText, testBlock, testDoc } from './test-helpers.js'

describe('richdoc mention extraction', () => {
  it('collects mentions from nested content and dedupes', () => {
    const doc = testDoc([
      testBlock('paragraph', {
        content: [
          ...richText('hi '),
          { type: 'mention', userId: 'usr_2', label: 'Bee' },
          { type: 'mention', userId: 'usr_2', label: 'Bee' },
        ],
      }),
      testBlock('quote', {
        content: [{ type: 'mention', userId: 'usr_3', label: 'Cee' }],
      }),
      testBlock('callout', {
        tone: 'info',
        title: [{ type: 'mention', userId: 'usr_4', label: 'Dee' }],
        content: richText('note'),
      }),
    ])
    expect(richDocMentionedUserIds(doc as never)).toEqual([
      'usr_2',
      'usr_3',
      'usr_4',
    ])
  })

  it('excludes the author and ignores code text', () => {
    const doc = testDoc([
      testBlock('paragraph', {
        content: [{ type: 'mention', userId: 'usr_1', label: 'Self' }],
      }),
      testBlock('code', { source: '@[x](user:usr_9) {type:mention}' }),
    ])
    expect(richDocMentionedUserIds(doc as never, 'usr_1')).toEqual([])
  })
})
