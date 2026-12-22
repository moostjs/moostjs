import type { ServerResponse } from 'node:http'
import { describe, expect, it } from 'vitest'

import type { TChunkLinksMap, TSSRMarkers, TSSRRenderResult } from '../src/utils'
import {
  createChunkLinks,
  DEFAULT_SSR_HEAD,
  DEFAULT_SSR_OUTLET,
  DEFAULT_SSR_STATE,
  sendSSRResponse,
} from '../src/utils'

const MARKERS: TSSRMarkers = {
  ssrOutlet: DEFAULT_SSR_OUTLET,
  ssrState: DEFAULT_SSR_STATE,
  ssrHead: DEFAULT_SSR_HEAD,
}

const TEMPLATE = `<html><head><!--ssr-head--><!--ssr-state--></head><body><!--ssr-outlet--></body></html>`

interface TFakeRes {
  statusCode: number
  headers: Record<string, string>
  body: string
  res: ServerResponse
}

function fakeRes(): TFakeRes {
  const state: TFakeRes = {
    statusCode: 0,
    headers: {},
    body: '',
    res: null as unknown as ServerResponse,
  }
  state.res = {
    get statusCode() {
      return state.statusCode
    },
    set statusCode(v: number) {
      state.statusCode = v
    },
    setHeader(name: string, value: string) {
      // Node stores header names case-insensitively.
      state.headers[name.toLowerCase()] = value
    },
    end(body: string) {
      state.body = body
    },
  } as unknown as ServerResponse

  return state
}

function render(fake: TFakeRes, result: TSSRRenderResult, template = TEMPLATE) {
  sendSSRResponse(fake.res, template, MARKERS, result)
}

describe('sendSSRResponse', () => {
  it('substitutes outlet, state and head markers', () => {
    const fake = fakeRes()
    render(fake, { html: '<div>app</div>', state: '{"a":1}', head: '<title>Hi</title>' })
    expect(fake.body).toBe(
      `<html><head><title>Hi</title><script>window.__SSR_STATE__={"a":1}</script></head><body><div>app</div></body></html>`,
    )
  })

  it('keeps user data in the state from closing or opening a script (XSS)', () => {
    const data = { a: '</script><script>alert(1)</script>', b: '<!--<script>', c: '\\<' }
    // already escaped serializers produce no raw `<`: both forms stay the same data
    const escaped = JSON.stringify(data).replaceAll('<', String.raw`\u003C`)
    for (const state of [JSON.stringify(data), escaped]) {
      const fake = fakeRes()
      render(fake, { html: '', state })
      expect(fake.body.match(/<\/?script|<!--/g)).toEqual(['<script', '</script'])
      const script = /<script>(.*)<\/script>/.exec(fake.body)![1]
      const window: { __SSR_STATE__?: unknown } = {}
      new Function('window', script)(window)
      expect(window.__SSR_STATE__).toEqual(data)
    }
  })

  it('defaults status to 200 and Content-Type to text/html', () => {
    const fake = fakeRes()
    render(fake, { html: 'x' })
    expect(fake.statusCode).toBe(200)
    expect(fake.headers['content-type']).toBe('text/html')
  })

  it('emits no state script and no head when those fields are absent', () => {
    const fake = fakeRes()
    render(fake, { html: 'x' })
    expect(fake.body).toBe(`<html><head></head><body>x</body></html>`)
  })

  it('applies a custom status code', () => {
    const fake = fakeRes()
    render(fake, { html: 'not found', status: 404 })
    expect(fake.statusCode).toBe(404)
  })

  it('applies extra headers, letting the render override Content-Type', () => {
    const fake = fakeRes()
    render(fake, {
      html: '',
      status: 301,
      headers: { location: '/new', 'cache-control': 'no-store', 'Content-Type': 'text/plain' },
    })
    expect(fake.statusCode).toBe(301)
    expect(fake.headers.location).toBe('/new')
    expect(fake.headers['cache-control']).toBe('no-store')
    expect(fake.headers['content-type']).toBe('text/plain')
  })

  it('is a no-op for markers missing from the template (backwards compatible)', () => {
    const fake = fakeRes()
    const plain = `<html><body>static</body></html>`
    render(fake, { html: 'x', state: '{}', head: '<title/>' }, plain)
    expect(fake.body).toBe(plain)
  })

  it('inserts $-sequences in payloads literally (no String.replace pattern interpretation)', () => {
    const fake = fakeRes()
    render(fake, {
      html: 'price $5 & $$ and $& and $1',
      state: '{"re":"$&$1$`"}',
      head: '<meta content="$$$&">',
    })
    expect(fake.body).toContain('price $5 & $$ and $& and $1')
    expect(fake.body).toContain('<script>window.__SSR_STATE__={"re":"$&$1$`"}</script>')
    expect(fake.body).toContain('<meta content="$$$&">')
  })
})

describe('sendSSRResponse — CSP nonce', () => {
  /** A template as Vite builds it with `html.cspNonce: 'NONCE_PH'`. */
  const VITE_TEMPLATE =
    `<html><head><meta property="csp-nonce" nonce="NONCE_PH"><!--ssr-head-->` +
    `<script type="module" nonce="NONCE_PH" src="/assets/app.js"></script></head>` +
    `<body><!--ssr-outlet--><!--ssr-state--></body></html>`
  const withPlaceholder = (fake: TFakeRes, result: TSSRRenderResult) =>
    sendSSRResponse(fake.res, VITE_TEMPLATE, { ...MARKERS, cspNonce: 'NONCE_PH' }, result)

  it('puts the nonce on the state script', () => {
    const fake = fakeRes()
    render(fake, { html: 'x', state: '{"a":1}', nonce: 'r4nd0m+/Nonce==' })
    expect(fake.body).toContain(
      '<script nonce="r4nd0m+/Nonce==">window.__SSR_STATE__={"a":1}</script>',
    )
  })

  it("replaces Vite's html.cspNonce placeholder with the render's nonce", () => {
    const fake = fakeRes()
    withPlaceholder(fake, { html: 'x', state: '{}', nonce: 'abc-DEF_123' })
    expect(fake.body).not.toContain('NONCE_PH')
    expect(fake.body).toContain('<meta property="csp-nonce" nonce="abc-DEF_123">')
    expect(fake.body).toContain('<script type="module" nonce="abc-DEF_123" src="/assets/app.js">')
    expect(fake.body).toContain('<script nonce="abc-DEF_123">window.__SSR_STATE__={}</script>')
  })

  it('leaves the template and the state script alone without a nonce', () => {
    const fake = fakeRes()
    withPlaceholder(fake, { html: 'x', state: '{}' })
    expect(fake.body).toContain('nonce="NONCE_PH"')
    expect(fake.body).toContain('<script>window.__SSR_STATE__={}</script>')
  })

  it('does not touch rendered markup that happens to contain the placeholder', () => {
    const fake = fakeRes()
    withPlaceholder(fake, { html: '<p nonce="NONCE_PH">user text</p>', nonce: 'n0nce' })
    expect(fake.body).toContain('<p nonce="NONCE_PH">user text</p>')
  })

  it('rejects a nonce that is not base64/base64url before writing anything', () => {
    for (const nonce of [
      'abc" onload="alert(1)',
      'abc"><script>alert(1)</script>',
      "abc' x='",
      'abc def',
      'a=b',
      '',
      42 as unknown as string,
    ]) {
      const fake = fakeRes()
      expect(() =>
        withPlaceholder(fake, { html: 'x', state: '{}', nonce, headers: { 'x-a': '1' } }),
      ).toThrow(/invalid `nonce`/)
      expect(fake.body).toBe('')
      expect(fake.headers).toEqual({})
      expect(fake.statusCode).toBe(0)
    }
  })

  it('does not echo a rejected nonce in the error message', () => {
    const fake = fakeRes()
    const attempt = '"><img src=x onerror=alert(1)>'
    let message = ''
    try {
      render(fake, { html: 'x', nonce: attempt })
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toContain('invalid `nonce`')
    expect(message).not.toContain(attempt)
  })
})

describe('sendSSRResponse — chunk links of the rendered modules', () => {
  /** A template as Vite builds it: entry script, a shared chunk and the entry CSS in <head>. */
  const ENTRY_TAGS =
    '<script type="module" crossorigin src="/assets/index-a1.js"></script>' +
    '<link rel="modulepreload" crossorigin href="/assets/vendor-b2.js">' +
    '<link rel="stylesheet" crossorigin href="/assets/index-c3.css">'
  const BUILT_TEMPLATE =
    `<html><head><!--ssr-head-->${ENTRY_TAGS}</head>` +
    '<body><!--ssr-outlet--><!--ssr-state--></body></html>'
  /** The plugin's chunk-links map: per lazy chunk its URLs (`base` included), module id → chunk. */
  const MANIFEST: TChunkLinksMap = {
    links: [
      ['/assets/About-d4.js', '/assets/About-e5.css'],
      // a chunk importing the template's vendor chunk and About's chunk
      [
        '/assets/Card-g7.js',
        '/assets/vendor-b2.js',
        '/assets/About-d4.js',
        '/assets/About-e5.css',
        '/assets/Card-h8.css',
      ],
      ['/assets/legacy-j0.mjs'],
    ],
    modules: {
      'src/pages/About.vue': 0,
      'src/components/Card.vue': 1,
      'src/components/CardBody.vue': 1,
      'src/legacy.ts': 2,
    },
  }
  const css = (href: string, attrs = '') =>
    `<link rel="stylesheet" crossorigin href="${href}"${attrs}>`
  const js = (href: string, attrs = '') =>
    `<link rel="modulepreload" crossorigin href="${href}"${attrs}>`

  const withLinks = (
    result: TSSRRenderResult,
    template = BUILT_TEMPLATE,
    manifest: TChunkLinksMap = MANIFEST,
  ) => {
    const fake = fakeRes()
    const chunkLinks = createChunkLinks(manifest, template)
    sendSSRResponse(fake.res, template, { ...MARKERS, chunkLinks }, result)
    return fake.body
  }

  it("links the rendered modules' CSS and JS before </head>, after the template's head tags", () => {
    const body = withLinks({
      html: 'x',
      head: '<title>About</title>',
      modules: new Set(['src/App.vue', 'src/pages/About.vue']),
    })
    expect(body).toBe(
      `<html><head><title>About</title>${ENTRY_TAGS}` +
        `${js('/assets/About-d4.js')}${css('/assets/About-e5.css')}</head><body>x</body></html>`,
    )
  })

  it('dedupes in first-seen order and skips files the template links', () => {
    const body = withLinks({
      html: 'x',
      modules: [
        'src/pages/About.vue',
        'src/components/Card.vue',
        'src/components/CardBody.vue',
        'src/legacy.ts',
      ],
    })
    expect(body).toContain(
      `${js('/assets/About-d4.js')}${css('/assets/About-e5.css')}` +
        `${js('/assets/Card-g7.js')}${css('/assets/Card-h8.css')}` +
        `${js('/assets/legacy-j0.mjs')}</head>`,
    )
    // vendor-b2.js stays the template's own modulepreload, nothing else is added
    expect(body.split('vendor-b2.js')).toHaveLength(2)
  })

  it('adds nothing without modules, for modules missing from the map, or without the map', () => {
    const plain = fakeRes()
    sendSSRResponse(plain.res, BUILT_TEMPLATE, MARKERS, { html: 'x' })
    // no map: dev, or a client not built by the plugin
    const noMap = fakeRes()
    sendSSRResponse(noMap.res, BUILT_TEMPLATE, MARKERS, {
      html: 'x',
      modules: ['src/pages/About.vue'],
    })
    for (const body of [
      withLinks({ html: 'x' }),
      withLinks({ html: 'x', modules: [] }),
      withLinks({ html: 'x', modules: ['src/unknown.vue', 'src/App.vue'] }),
      noMap.body,
    ]) {
      expect(body).toBe(plain.body)
    }
  })

  it("carries the render's nonce", () => {
    const body = withLinks({ html: 'x', modules: ['src/pages/About.vue'], nonce: 'n0nce+/=' })
    const nonce = ' nonce="n0nce+/="'
    expect(body).toContain(
      `${js('/assets/About-d4.js', nonce)}${css('/assets/About-e5.css', nonce)}</head>`,
    )
  })

  it('goes before </head> wherever the ssrHead marker sits (or without one)', () => {
    for (const template of [
      '<html><head><title>T</title></head><body><!--ssr-head--><!--ssr-outlet--></body></html>',
      '<html><HEAD><title>T</title></HEAD><body><!--ssr-outlet--></body></html>',
    ]) {
      const body = withLinks({ html: 'x', modules: ['src/pages/About.vue'] }, template)
      expect(body).toContain(`<title>T</title>${js('/assets/About-d4.js')}`)
      expect(body).toMatch(/About-e5\.css"><\/head>/i)
    }
  })

  it('does not search the rendered payloads for </head>', () => {
    const body = withLinks({
      html: '<pre>&lt;/head&gt; </head></pre>',
      modules: ['src/pages/About.vue'],
    })
    expect(body).toContain(`${css('/assets/About-e5.css')}</head><body><pre>`)
  })

  it('escapes the href, and matches the escaped form against the template', () => {
    const template =
      '<html><head><link rel="stylesheet" crossorigin href="/assets/a&amp;b.css"></head>' +
      '<body><!--ssr-outlet--></body></html>'
    const body = withLinks({ html: 'x', modules: ['src/x.vue'] }, template, {
      links: [['/assets/a&b.css', '/assets/q"><script>alert(1)</script>.js']],
      modules: { 'src/x.vue': 0 },
    })
    expect(body.split('a&amp;b.css')).toHaveLength(2)
    expect(body).toContain(js('/assets/q&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;.js'))
    expect(body).not.toContain('<script>alert(1)')
  })
})
