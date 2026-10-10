import { describe, expect, it } from 'vitest'

import {
  collectExportImageUrls,
  embedExportImages,
  PLAN_EXPORT_ASSET_BUDGETS,
  rewriteEmbeddedSources,
} from '../wiki.plan-export.assets.js'

function stubFetch(
  respond: (url: string) => {
    status: number
    contentType: string
    body: Uint8Array
    contentLength?: number
  }
) {
  return async (url: string) => {
    const answer = respond(url)
    return {
      status: answer.status,
      headers: {
        get: (name: string) => {
          if (name === 'content-type') return answer.contentType
          if (name === 'content-length')
            return answer.contentLength === undefined
              ? null
              : String(answer.contentLength)
          return null
        },
      },
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(answer.body)
          controller.close()
        },
      }),
    }
  }
}

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])

describe('collectExportImageUrls', () => {
  it('collects image urls in order without duplicates', () => {
    expect(
      collectExportImageUrls({
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_a',
            type: 'image',
            data: { url: 'https://cdn.example/a.png', alt: '' },
          },
          {
            id: 'blk_b',
            type: 'paragraph',
            data: { content: [{ type: 'text', text: 'x' }] },
          },
          {
            id: 'blk_c',
            type: 'image',
            data: { url: 'https://cdn.example/a.png', alt: '' },
          },
          {
            id: 'blk_d',
            type: 'image',
            data: { url: 'https://cdn.example/b.png', alt: '' },
          },
        ],
      } as never)
    ).toEqual(['https://cdn.example/a.png', 'https://cdn.example/b.png'])
  })
})

describe('embedExportImages', () => {
  const allowedHosts = ['cdn.example']

  it('cancels an oversized stream without trusting content-length', async () => {
    let canceled = false
    let reads = 0
    const result = await embedExportImages(['https://cdn.example/a.png'], {
      allowedHosts,
      budgets: { perAssetBytes: 8, totalBytes: 16, maxAssets: 1 },
      fetchImpl: async () => ({
        status: 200,
        headers: {
          get: (name) => (name === 'content-type' ? 'image/png' : '1'),
        },
        body: new ReadableStream<Uint8Array>({
          pull(controller) {
            reads += 1
            controller.enqueue(new Uint8Array(5))
          },
          cancel() {
            canceled = true
          },
        }),
      }),
    })
    expect(canceled).toBe(true)
    expect(reads).toBeLessThanOrEqual(3)
    expect(result.assetsEmbedded.count).toBe(0)
    expect(result.externalRefs[0]?.reason).toBe(
      'exceeds the per-asset byte budget'
    )
  })

  it('embeds approved images as data uris', async () => {
    const result = await embedExportImages(['https://cdn.example/a.png'], {
      allowedHosts,
      fetchImpl: stubFetch(() => ({
        status: 200,
        contentType: 'image/png',
        body: PNG,
      })),
    })
    expect(result.externalRefs).toEqual([])
    expect(result.assetsEmbedded).toEqual({ count: 1, bytes: PNG.length })
    expect(result.embedded.get('https://cdn.example/a.png')).toMatch(
      /^data:image\/png;base64,/
    )
  })

  it('refuses unapproved hosts without fetching', async () => {
    let calls = 0
    const result = await embedExportImages(['https://evil.example/a.png'], {
      allowedHosts,
      fetchImpl: stubFetch(() => {
        calls += 1
        return { status: 200, contentType: 'image/png', body: PNG }
      }),
    })
    expect(calls).toBe(0)
    expect(result.externalRefs).toEqual([
      {
        url: 'https://evil.example/a.png',
        reason: 'host is not approved for embedding',
      },
    ])
  })

  it('never embeds signed or parameterized urls', async () => {
    let calls = 0
    const result = await embedExportImages(
      [
        'https://cdn.example/a.png?sig=secret',
        'https://cdn.example/b.png#frag',
      ],
      {
        allowedHosts,
        fetchImpl: stubFetch(() => {
          calls += 1
          return { status: 200, contentType: 'image/png', body: PNG }
        }),
      }
    )
    expect(calls).toBe(0)
    expect(result.externalRefs).toHaveLength(2)
    expect(result.externalRefs[0]?.reason).toMatch(/never embedded/)
  })

  it('refuses redirects, errors, and wrong content types', async () => {
    const result = await embedExportImages(
      [
        'https://cdn.example/moved.png',
        'https://cdn.example/gone.png',
        'https://cdn.example/page.html',
      ],
      {
        allowedHosts,
        fetchImpl: stubFetch((url) => {
          if (url.endsWith('moved.png'))
            return { status: 302, contentType: 'image/png', body: PNG }
          if (url.endsWith('gone.png'))
            return { status: 404, contentType: 'image/png', body: PNG }
          return { status: 200, contentType: 'text/html', body: PNG }
        }),
      }
    )
    expect(result.embedded.size).toBe(0)
    expect(result.externalRefs.map((ref) => ref.reason)).toEqual([
      'asset fetch returned status 302',
      'asset fetch returned status 404',
      'content type text/html is not embeddable',
    ])
  })

  it('enforces per-asset and total budgets', async () => {
    const big = new Uint8Array(16)
    const perAsset = await embedExportImages(['https://cdn.example/a.png'], {
      allowedHosts,
      budgets: { ...PLAN_EXPORT_ASSET_BUDGETS, perAssetBytes: 8 },
      fetchImpl: stubFetch(() => ({
        status: 200,
        contentType: 'image/png',
        body: big,
      })),
    })
    expect(perAsset.externalRefs[0]?.reason).toMatch(/per-asset/)
    const total = await embedExportImages(
      ['https://cdn.example/a.png', 'https://cdn.example/b.png'],
      {
        allowedHosts,
        budgets: { ...PLAN_EXPORT_ASSET_BUDGETS, totalBytes: 10 },
        fetchImpl: stubFetch(() => ({
          status: 200,
          contentType: 'image/png',
          body: new Uint8Array(8),
        })),
      }
    )
    expect(total.assetsEmbedded.count).toBe(1)
    expect(total.externalRefs[0]?.reason).toMatch(/total embed budget/)
  })

  it('refuses svg with active content', async () => {
    const hostile = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><circle onload="x()"/></svg>'
    )
    const result = await embedExportImages(['https://cdn.example/a.svg'], {
      allowedHosts,
      fetchImpl: stubFetch(() => ({
        status: 200,
        contentType: 'image/svg+xml',
        body: hostile,
      })),
    })
    expect(result.embedded.size).toBe(0)
    expect(result.externalRefs[0]?.reason).toMatch(/svg refused/)
  })

  it('embeds inert svg', async () => {
    const inert = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><circle cx="1"/></svg>'
    )
    const result = await embedExportImages(['https://cdn.example/a.svg'], {
      allowedHosts,
      fetchImpl: stubFetch(() => ({
        status: 200,
        contentType: 'image/svg+xml',
        body: inert,
      })),
    })
    expect(result.externalRefs).toEqual([])
    expect(result.assetsEmbedded.count).toBe(1)
  })
})

describe('rewriteEmbeddedSources', () => {
  it('rewrites escaped src attributes to data uris', () => {
    const html =
      '<figure><img src="https://cdn.example/a.png?x=1&amp;y=2" alt=""></figure>'
    expect(
      rewriteEmbeddedSources(
        html,
        new Map([
          ['https://cdn.example/a.png?x=1&y=2', 'data:image/png;base64,AA'],
        ])
      )
    ).toBe('<figure><img src="data:image/png;base64,AA" alt=""></figure>')
  })
})
