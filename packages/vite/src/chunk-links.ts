import { relative } from 'node:path'
import type { Plugin } from 'vite'
import { normalizePath } from 'vite'

import type { TChunkLinksMap } from './utils'
import { CHUNK_LINKS_FILE, PLUGIN_NAME } from './utils'

/**
 * Writes {@link CHUNK_LINKS_FILE} ({@link TChunkLinksMap}) into an SSR client build: for every
 * non-entry chunk, the URLs Vite's preload helper loads for it — the chunk, the chunks it imports
 * and their CSS, in the helper's order — and its modules keyed like Vite's SSR manifest and Vue's
 * `ctx.modules` (the path relative to the root). Entry chunks are left out (`index.html` links
 * them), and so are assets (`?url` imports, images, fonts): the production server links nothing
 * else.
 */
export function chunkLinksPlugin(): Plugin {
  return {
    name: `${PLUGIN_NAME}:chunk-links`,
    apply: 'build',
    generateBundle: {
      // after Vite's own passes (pure-CSS chunks removed, CSS metadata final)
      order: 'post',
      handler(_output, bundle) {
        if (this.environment.name !== 'client') {
          return
        }
        const { base, root } = this.environment.config
        /** The chunk, then the chunks it imports, then its own CSS — as Vite's preload deps. */
        const collect = (fileName: string, hrefs: string[], seen: Set<string>) => {
          const chunk = bundle[fileName]
          if (seen.has(fileName) || chunk?.type !== 'chunk' || chunk.isEntry) {
            return
          }
          seen.add(fileName)
          hrefs.push(base + fileName)
          for (const imported of chunk.imports) {
            collect(imported, hrefs, seen)
          }
          for (const css of chunk.viteMetadata?.importedCss ?? []) {
            hrefs.push(base + css)
          }
        }
        const map: TChunkLinksMap = { links: [], modules: {} }
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'chunk' || chunk.isEntry) {
            continue
          }
          const hrefs: string[] = []
          collect(chunk.fileName, hrefs, new Set())
          const index = map.links.push(hrefs) - 1
          for (const id of Object.keys(chunk.modules)) {
            map.modules[normalizePath(relative(root, id))] = index
          }
        }
        this.emitFile({ type: 'asset', fileName: CHUNK_LINKS_FILE, source: JSON.stringify(map) })
      },
    },
  }
}
