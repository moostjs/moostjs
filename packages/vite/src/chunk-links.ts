import { join, relative } from 'node:path'
import type { HtmlTagDescriptor, Plugin, Rollup } from 'vite'
import { normalizePath } from 'vite'

import type { TChunkLinksMap } from './utils'
import { CHUNK_LINKS_FILE, PLUGIN_NAME } from './utils'

/** The URLs of a lazy chunk, as Vite's preload deps: the chunk, the ones it imports, then its CSS. */
function chunkHrefs(bundle: Rollup.OutputBundle, base: string, chunk: Rollup.OutputChunk) {
  const hrefs: string[] = []
  const seen = new Set<string>()
  const collect = (fileName: string) => {
    const { [fileName]: file } = bundle
    if (seen.has(fileName) || file?.type !== 'chunk' || file.isEntry) {
      return
    }
    seen.add(fileName)
    hrefs.push(base + fileName)
    file.imports.forEach((imported) => collect(imported))
    for (const css of file.viteMetadata?.importedCss ?? []) {
      hrefs.push(base + css)
    }
  }
  collect(chunk.fileName)
  return hrefs
}

/**
 * The option `preload`: links the chunks of `files`, which the page loads with `import()`, in the
 * built HTML, so that the browser gets them beside the script that imports them.
 */
export function preloadPlugin(files: string[]): Plugin {
  let base = '/'
  let root = ''
  return {
    name: `${PLUGIN_NAME}:preload`,
    apply: 'build',
    configResolved(config) {
      ;({ base, root } = config)
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle = {} }) {
        const chunks = Object.values(bundle).filter((file) => file.type === 'chunk')
        const hrefs = files.flatMap((file) => {
          const id = normalizePath(join(root, file))
          const chunk =
            chunks.find(({ facadeModuleId }) => facadeModuleId === id) ??
            chunks.find(({ modules }) => id in modules)
          if (!chunk) {
            throw new Error(`[${PLUGIN_NAME}] preload: no page of this build loads "${file}".`)
          }
          return chunkHrefs(bundle, base, chunk)
        })
        return [...new Set(hrefs)]
          .filter((href) => !html.includes(`href="${href}"`))
          .map((href): HtmlTagDescriptor => {
            // (a style is not applied yet: import() adds the stylesheet, in its order)
            const kind = href.endsWith('.css')
              ? { rel: 'preload', as: 'style' }
              : { rel: 'modulepreload' }
            return { tag: 'link', attrs: { ...kind, crossorigin: true, href }, injectTo: 'head' }
          })
      },
    },
  }
}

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
        const map: TChunkLinksMap = { links: [], modules: {} }
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'chunk' || chunk.isEntry) {
            continue
          }
          const index = map.links.push(chunkHrefs(bundle, base, chunk)) - 1
          for (const id of Object.keys(chunk.modules)) {
            map.modules[normalizePath(relative(root, id))] = index
          }
        }
        this.emitFile({ type: 'asset', fileName: CHUNK_LINKS_FILE, source: JSON.stringify(map) })
      },
    },
  }
}
