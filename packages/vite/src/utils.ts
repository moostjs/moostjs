import type { IncomingMessage, ServerResponse } from 'node:http'
import { readFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import type { Server } from 'node:net'
import type { Duplex } from 'node:stream'

import { createLogger } from 'moost'
import type { EnvironmentModuleNode } from 'vite'

export const PLUGIN_NAME = 'moost-vite'
export const DEFAULT_SSR_OUTLET = '<!--ssr-outlet-->'
export const DEFAULT_SSR_STATE = '<!--ssr-state-->'
export const DEFAULT_SSR_HEAD = '<!--ssr-head-->'

/** The value an SSR `render(url)` function may return. Only `html` is required. */
export interface TSSRRenderResult {
  /** Server-rendered app markup, substituted into the `ssrOutlet` marker. */
  html: string
  /**
   * Serialized app state, e.g. `JSON.stringify(state)`. Wrapped in
   * `<script>window.__SSR_STATE__=…</script>` and substituted into the `ssrState` marker
   * (nothing is emitted when absent). Every `<` is written as `\u003C`, so a string in the state
   * cannot close the script.
   */
  state?: string
  /**
   * Ready-to-insert `<head>` tags (`<title>`, `<meta>`, canonical, Open Graph,
   * JSON-LD, …), substituted verbatim into the `ssrHead` marker. This is exactly
   * the shape head managers emit (e.g. unhead's `renderSSRHead(head).headTags`).
   */
  head?: string
  /** HTTP status code for the response (default `200`) — e.g. `404` for a soft-404, `301` for a redirect. */
  status?: number
  /** Extra response headers — e.g. `cache-control`, or `location` alongside `status: 301`. */
  headers?: Record<string, string>
  /**
   * A fresh CSP nonce for this response (base64 or base64url characters only; anything else
   * fails the render). It is set on the `__SSR_STATE__` script and replaces the `html.cspNonce`
   * placeholder (set in the Vite config itself) in the page template. Send the matching
   * `Content-Security-Policy` in `headers`, and put it on your own `head` tags. Without a
   * nonce — and in the SPA shell or any other static HTML — the placeholder ships unchanged:
   * never put the placeholder in a CSP header.
   */
  nonce?: string
  /**
   * Ids of the modules rendered during SSR — with Vue, `ctx.modules` of the SSR context passed
   * to `renderToString(app, ctx)`. The production server links their lazy chunks and CSS before
   * `</head>`, so lazy-loaded components and routes are styled on first paint. Ignored in dev.
   */
  modules?: Iterable<string>
}

/**
 * Context of the incoming page request, passed as the optional second argument
 * to the SSR `render()` entry.
 */
export interface TSSRRenderContext {
  /** Raw request headers of the page request (node `IncomingMessage.headers`). */
  headers: IncomingMessage['headers']
  /** HTTP method of the page request: `GET`, or `HEAD` (the page is rendered, its body not sent). */
  method: string
  /** Escape hatch for everything else (socket address, etc.). */
  req: IncomingMessage
}

/** The SSR entry contract: `render(url, ctx?)`. `ctx` is optional. */
export type TSSRRender = (
  url: string,
  ctx?: TSSRRenderContext,
) => Promise<TSSRRenderResult> | TSSRRenderResult

/**
 * The subset of `MoostHttp` (via `WooksHttp`)
 * that {@link renderSSRPage} needs to run a render inside an HTTP event context.
 * Structural on purpose: in dev the instance comes from Vite's SSR module graph,
 * not from this package's own import.
 */
export interface TSSRHttpContextRunner {
  withHttpContext<T>(
    req: IncomingMessage,
    res: ServerResponse,
    fn: () => T,
  ): Promise<{ result: Awaited<T>; response: { getSetCookieStrings: () => string[] } }>
}

/** An `upgrade` listener of a Node HTTP server. */
export type TUpgradeListener = (req: IncomingMessage, socket: Duplex, head: Buffer) => void

/**
 * The parts of `MoostHttp` the server that listens in its place needs; structural for the same
 * reason as {@link TSSRHttpContextRunner}.
 */
export interface TMoostHttpServerHost {
  getServerCb(): (req: IncomingMessage, res: ServerResponse) => void
  getHttpApp(): {
    getWooks(): { matchRoute(method: string, path: string): object | null }
    attachServer(server?: Server): void
    hasUpgradeHandler(): boolean
    getUpgradeCb(): TUpgradeListener
  }
}

/** The app's WebSocket upgrade listener; `undefined` when no WebSocket adapter uses the HTTP app. */
export function getUpgradeListener(
  http: TMoostHttpServerHost | null | undefined,
): TUpgradeListener | undefined {
  const httpApp = http?.getHttpApp()
  // Without a WebSocket adapter `getUpgradeCb()` destroys every socket
  return httpApp?.hasUpgradeHandler() ? httpApp.getUpgradeCb() : undefined
}

/**
 * Invokes the SSR `render()` for a page request. Shared by all three render call
 * sites so the render contract stays identical across them:
 * - always passes the page request context ({@link TSSRRenderContext}) as the
 *   second `render()` argument;
 * - when a Moost HTTP adapter is provided (and supports it), runs the render
 *   inside an HTTP event context seeded from the real `(req, res)` pair, so
 *   SSR-time `fetch('/api/...')` self-calls inherit the viewer's identity
 *   headers (`forwardHeaders`) instead of arriving anonymous, and `Set-Cookie`
 *   headers from those self-calls are drained onto the page response;
 * - degrades to a plain `render(url, ctx)` call when the adapter is absent or
 *   predates `withHttpContext`.
 */
export async function renderSSRPage(opts: {
  render: TSSRRender
  url: string
  req: IncomingMessage
  res: ServerResponse
  http?: TSSRHttpContextRunner | null
}): Promise<TSSRRenderResult> {
  const { render, url, req, res, http } = opts
  const ctx: TSSRRenderContext = { headers: req.headers, method: req.method || 'GET', req }
  if (http && typeof http.withHttpContext === 'function') {
    const { result, response } = await http.withHttpContext(req, res, () => render(url, ctx))
    for (const cookie of response.getSetCookieStrings()) {
      res.appendHeader('set-cookie', cookie)
    }
    return result
  }
  return render(url, ctx)
}

/** The HTML placeholders substituted by {@link sendSSRResponse}, and what else fills the page. */
export interface TSSRMarkers {
  ssrOutlet: string
  ssrState: string
  ssrHead: string
  /** Vite's `html.cspNonce` value: the template's `nonce="…"` attributes carrying it get the render's nonce. */
  cspNonce?: string
  /** Production only: the `<link>` tags for a render's `modules` (see {@link createChunkLinks}). */
  chunkLinks?: TSSRChunkLinks
}

/** A CSP nonce: base64 / base64url characters, optional `=` padding. */
const NONCE_RE = /^[\w+/-]+={0,2}$/

/** Written into an SSR client build by the plugin: the URLs of each module's lazy chunks + CSS. */
export const CHUNK_LINKS_FILE = '.vite/moost-chunk-links.json'

/** The content of {@link CHUNK_LINKS_FILE}. */
export interface TChunkLinksMap {
  /** One URL list per lazy chunk: the chunk, the chunks it imports and their CSS. */
  links: string[][]
  /** Module id → index of its chunk's list in `links`. */
  modules: Record<string, number>
}

/** The `<link>` tags for the client files of the rendered `modules` (`nonceAttr`: ` nonce="…"`). */
export type TSSRChunkLinks = (modules: Iterable<string>, nonceAttr: string) => string

const ATTR_ESCAPES: Record<string, string> = {
  '"': '&quot;',
  '&': '&amp;',
  "'": '&#39;',
  '<': '&lt;',
  '>': '&gt;',
}

/** Escapes a double-quoted attribute value as Vite does for the tags it writes in `index.html`. */
function escapeAttr(value: string): string {
  return value.replace(/["&'<>]/g, (ch) => ATTR_ESCAPES[ch])
}

/**
 * Builds the resolver of the `<link>` tags for a render's `modules` from {@link CHUNK_LINKS_FILE},
 * once per process: `<link rel="stylesheet">` for CSS, `<link rel="modulepreload">` for chunks,
 * none for files the template already links; deduplicated per render, in first-seen order.
 */
export function createChunkLinks(map: TChunkLinksMap, template: string): TSSRChunkLinks {
  /** file → its tag without the closing `>` (a nonce goes there), `''` when the template links it */
  const tagOf = new Map<string, string>()
  const fileTag = (file: string): string => {
    let tag = tagOf.get(file)
    if (tag === undefined) {
      const rel = file.endsWith('.css') ? 'stylesheet' : 'modulepreload'
      const href = escapeAttr(file)
      tag = template.includes(`href="${href}"`)
        ? ''
        : `<link rel="${rel}" crossorigin href="${href}"`
      tagOf.set(file, tag)
    }
    return tag
  }
  const tagLists = map.links.map((files) => files.map((file) => fileTag(file)).filter(Boolean))
  const listOf = map.modules
  return (modules, nonceAttr) => {
    const tags = new Set<string>()
    for (const id of modules) {
      for (const tag of tagLists[listOf[id]] ?? []) {
        tags.add(tag)
      }
    }
    return [...tags].map((tag) => `${tag}${nonceAttr}>`).join('')
  }
}

/**
 * Applies an SSR render result to the HTTP response: sets the status code and
 * headers, then fills the outlet, state and head markers, the CSP nonce and (in
 * production) the `<link>` tags of the rendered modules into the template.
 * Shared by all three render call sites (the dev middleware, the dev
 * `createSSRServer` branch and the prod `createSSRServer` branch) so the render
 * contract stays identical across them.
 *
 * A missing marker in the template is a no-op `String.replace`, and headers from
 * the render result are applied after the default `Content-Type: text/html` so a
 * render can override it. Replacements use a function argument so `$`-sequences in the
 * rendered payloads (JSON state, JSON-LD `<head>` tags) are inserted literally
 * rather than interpreted as `String.replace` special patterns.
 */
export function sendSSRResponse(
  res: ServerResponse,
  template: string,
  markers: TSSRMarkers,
  result: TSSRRenderResult,
): void {
  const { nonce } = result
  if (nonce !== undefined && (typeof nonce !== 'string' || !NONCE_RE.test(nonce))) {
    // checked before anything is written; the value is not echoed (it would land in the 500 body)
    throw new TypeError(
      'SSR render returned an invalid `nonce`: use base64 or base64url characters only ' +
        '(A-Z, a-z, 0-9, +, /, -, _, with optional trailing =)',
    )
  }
  res.statusCode = result.status ?? 200
  res.setHeader('Content-Type', 'text/html')
  for (const [key, value] of Object.entries(result.headers ?? {})) {
    res.setHeader(key, value)
  }
  const nonceAttr = nonce ? ` nonce="${nonce}"` : ''
  // `<` can only be inside a string of the serialized state, where the escape means the same;
  // raw, `</script>` or `<!--` in user data would end or swallow the script (XSS)
  const stateScript = result.state
    ? `<script${nonceAttr}>window.__SSR_STATE__=${result.state.replaceAll('<', String.raw`\u003C`)}</script>`
    : ''
  let page =
    nonce && markers.cspNonce
      ? template.split(`nonce="${markers.cspNonce}"`).join(`nonce="${nonce}"`)
      : template
  const links = result.modules && markers.chunkLinks?.(result.modules, nonceAttr)
  if (links) {
    // before the template's </head> (rendered payloads are not searched), after every tag Vite
    // injected into <head>: lazy CSS cascades after the entry CSS
    page = page.replace(/<\/head>/i, (headEnd) => links + headEnd)
  }
  res.end(
    page
      .replace(markers.ssrOutlet, () => result.html)
      .replace(markers.ssrState, () => stateScript)
      .replace(markers.ssrHead, () => result.head ?? ''),
  )
}

/** The file a build makes of `entry`: `/src/main.tsx` is `main.js`. */
export function entryBasename(entry: string): string {
  return `${entry
    .split('/')
    .pop()!
    .replace(/\.[cm]?[jt]sx?$/, '')}.js`
}

/** The API mounts the dev server gates Moost with (see the plugin's `prefix`). */
export interface TDevMounts {
  prefixes: string[] | undefined
  prefixFallthrough: boolean
}

/**
 * Normalizes the `prefix` option (single mount or list of mounts) into a list of
 * normalized entries: leading slash ensured, trailing slash stripped.
 * Returns `undefined` when no prefix is configured (empty input included) —
 * the "route everything through Moost first" mode.
 */
export function normalizePrefixes(prefix?: string | string[] | null): string[] | undefined {
  if (!prefix) {
    return undefined
  }
  const normalized = (Array.isArray(prefix) ? prefix : [prefix]).filter(Boolean).map((entry) => {
    let value = entry
    if (!value.startsWith('/')) {
      value = `/${value}`
    }
    if (value.endsWith('/')) {
      value = value.slice(0, -1)
    }
    return value
  })
  return normalized.length > 0 ? normalized : undefined
}

/**
 * Checks whether a request url falls under any of the normalized prefix mounts:
 * exact match, a path segment below it, or the mount itself with a query string.
 */
export function matchesPrefix(url: string, prefixes: string[]): boolean {
  return prefixes.some((prefix) => {
    if (!url.startsWith(prefix)) {
      return false
    }
    const next = url[prefix.length]
    return next === undefined || next === '/' || next === '?'
  })
}

/**
 * Recursively gathers all importer modules upstream from a given module.
 *
 * @param {EnvironmentModuleNode | undefined} moduleNode - The starting module node.
 * @param {Set<EnvironmentModuleNode>} [visited] - A set of visited modules to avoid duplicates.
 * @returns {Set<EnvironmentModuleNode>} A set containing all discovered importer modules (including the start node).
 */
export function gatherAllImporters(
  moduleNode?: EnvironmentModuleNode,
  visited = new Set<EnvironmentModuleNode>(),
): Set<EnvironmentModuleNode> {
  if (!moduleNode) {
    return visited
  }
  if (visited.has(moduleNode)) {
    return visited
  }

  visited.add(moduleNode)
  if (moduleNode.importers) {
    for (const importer of moduleNode.importers) {
      gatherAllImporters(importer, visited)
    }
  }
  return visited
}

const logger = createLogger({ level: 99 }).createTopic(__DYE_DIM__ + __DYE_CYAN__ + PLUGIN_NAME)
export function getLogger() {
  return logger
}

function escapeRegex(str: string) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** The dependencies in `package.json` (without those of `ssr.noExternal`), and Node's own modules. */
export function getExternals({
  node,
  workspace,
  bundled = () => false,
}: {
  node: boolean
  workspace: boolean
  /** Whether a package goes into the bundle all the same. */
  bundled?: (name: string) => boolean
}) {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8').toString()) as {
    dependencies?: Record<string, string>
  }
  const packageNames = workspace
    ? Object.keys(pkg.dependencies || {})
    : Object.entries(pkg.dependencies || {})
        .filter(([key, ver]) => !ver.startsWith('workspace:'))
        .map((i) => i[0])
  const externals: RegExp[] = packageNames
    .filter((name) => !bundled(name))
    .map((name) => new RegExp(`^${escapeRegex(name)}(/|$)`))
  if (node) {
    externals.push(
      ...builtinModules.map((m) => new RegExp(`^${escapeRegex(m)}(/|$)`)),
      ...builtinModules.map((m) => new RegExp(`^node:${escapeRegex(m)}(/|$)`)),
    )
  }
  return externals
}
