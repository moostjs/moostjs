import { createHash } from 'node:crypto'
import type { Plugin } from 'vite'

import { BUILD_ID_FILE } from './prod-static'
import { PLUGIN_NAME } from './utils'

/** Name of the build-id `<meta>`; `client.ts` (import-free) repeats it in its selector. */
const BUILD_META_NAME = 'moost-build'

/** Written by `transformIndexHtml`, replaced by the id once the whole bundle is known. */
const ID_TOKEN = '__MOOST_BUILD_ID__'

const sha256 = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex')

/**
 * A short content hash of a build: the first 12 hex digits of the sha256 over
 * the sorted lines `<fileName> <sha256 of content>`. The same files give the
 * same id, in any order; any changed, added, removed or renamed file gives a
 * new one.
 */
export function computeBuildId(
  files: Iterable<{ fileName: string; content: string | Uint8Array }>,
): string {
  const lines = Array.from(files, (file) => `${file.fileName} ${sha256(file.content)}`)
  return sha256(lines.toSorted().join('\n')).slice(0, 12)
}

/**
 * Stamps every production client build (middleware mode: SPA and SSR) with a
 * build id: `<meta name="moost-build" content="<id>" data-url="<base>moost-build.json">`
 * in the client HTML (`/moost-build.json` when `base` is an absolute URL), and
 * {@link BUILD_ID_FILE} at the client build root.
 *
 * The id hashes the client bundle as emitted, HTML included (with the meta
 * still holding its placeholder), so it never depends on itself. Files Vite
 * copies from `public/` are not part of it.
 */
export function buildIdPlugin(): Plugin {
  let url = ''
  return {
    name: `${PLUGIN_NAME}:build-id`,
    apply: 'build',
    configResolved(config) {
      // An absolute base (a CDN) would point the check cross-origin, at a host that
      // may not have the file: use the one the app's own server serves.
      url = /^(?:https?:)?\/\//i.test(config.base)
        ? `/${BUILD_ID_FILE}`
        : `${config.base}${BUILD_ID_FILE}`
    },
    transformIndexHtml() {
      return [
        {
          tag: 'meta',
          attrs: { name: BUILD_META_NAME, content: ID_TOKEN, 'data-url': url },
          injectTo: 'head',
        },
      ]
    },
    generateBundle: {
      // after every other plugin, so the bundle (the HTML above all) is final
      order: 'post',
      handler(_output, bundle) {
        if (this.environment.name !== 'client') {
          return
        }
        const files = Object.values(bundle).map((file) => ({
          fileName: file.fileName,
          content: file.type === 'chunk' ? file.code : file.source,
        }))
        const id = computeBuildId(files)
        for (const file of Object.values(bundle)) {
          if (file.type === 'asset' && file.fileName.endsWith('.html')) {
            const html =
              typeof file.source === 'string' ? file.source : new TextDecoder().decode(file.source)
            file.source = html.replaceAll(ID_TOKEN, id)
          }
        }
        this.emitFile({ type: 'asset', fileName: BUILD_ID_FILE, source: JSON.stringify({ id }) })
      },
    },
  }
}
