import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'

import { scaffold } from '../src/scaffold'
import type { TPrompts } from '../src/types'

const dir = mkdtempSync(join(tmpdir(), 'create-moost-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

/** Scaffolds a project, returns a reader of its files. */
async function project(name: string, options: Partial<TPrompts>) {
  const targetDir = relative(process.cwd(), join(dir, name))
  await scaffold({
    targetDir,
    projectName: name,
    packageName: name,
    type: 'http',
    wf: false,
    ws: false,
    ssr: false,
    oxc: false,
    overwrite: false,
    ...options,
  } as TPrompts)
  return (file: string) => readFileSync(join(dir, name, file), 'utf8')
}

describe('create-moost scaffold', () => {
  it('bounds the static route of the workflow example to its folder', async () => {
    const read = await project('wf', { wf: true })
    const controller = read('src/controllers/app.controller.ts')
    expect(controller).toContain("serveFile(filePath, {\n      baseDir: './src/static',")
  })

  it('writes a .gitignore from a template npm does not strip on publish', async () => {
    for (const type of ['http', 'cli', 'ws', 'ssr'] as const) {
      const read = await project(`ignore-${type}`, { type })
      expect(read('.gitignore').split('\n')).toEqual(
        expect.arrayContaining(['node_modules', 'dist', '.env']),
      )
      expect(existsSync(join(dir, `ignore-${type}`, '_gitignore'))).toBe(false)
    }
    const templates = readdirSync(new URL('../templates', import.meta.url), { recursive: true })
    expect(templates.filter((file) => /(?:^|\/)\.(?:gitignore|npmrc)$/.test(String(file)))).toEqual(
      [],
    )
  })

  it('listens only once the WebSocket adapter is attached', async () => {
    // `listen()` wires the upgrades of the adapter it finds
    for (const wf of [false, true]) {
      const main = (await project(`order-${wf}`, { ws: true, wf }))('src/main.ts')
      expect(main.indexOf('new MoostWs(')).toBeGreaterThan(0)
      expect(main.indexOf('.listen(')).toBeGreaterThan(main.indexOf('new MoostWs('))
    }
    expect((await project('plain', {}))('src/main.ts')).toContain('.listen(3000')
  })

  it('imports only what the moost packages export', async () => {
    const packages = join(import.meta.dirname, '../..')
    const templates = join(import.meta.dirname, '../templates')
    const files = readdirSync(templates, { recursive: true }).map(String)
    const seen = new Set<string>()
    const missing: string[] = []
    for (const file of files.filter((f) => f.endsWith('.ts'))) {
      const source = readFileSync(join(templates, file), 'utf8')
      // (a type-only import leaves no trace at run time)
      for (const [, names, name] of source.matchAll(
        /^import \{([^}]*)\} from ["'](moost|@moostjs\/[\w-]+)["']/gm,
      )) {
        const folder = name.replace('@moostjs/', '')
        const module: object = await import(join(packages, folder, 'dist/index.mjs'))
        seen.add(folder)
        for (const item of names.split(',').map((n) => n.trim())) {
          if (item && !item.startsWith('type ') && !(item.split(' as ')[0] in module)) {
            missing.push(`${file}: ${item}`)
          }
        }
      }
    }
    expect(missing).toEqual([])
    expect([...seen].sort()).toEqual([
      'event-cli',
      'event-http',
      'event-wf',
      'event-ws',
      'moost',
      'vite',
    ])
  })

  it('has an SSR entry only with SSR', async () => {
    await project('spa', { type: 'ssr', ssr: false })
    await project('ssr', { type: 'ssr', ssr: true })
    expect(existsSync(join(dir, 'spa/src/entry-client.ts'))).toBe(true)
    expect(existsSync(join(dir, 'spa/src/entry-server.ts'))).toBe(false)
    expect(existsSync(join(dir, 'ssr/src/entry-server.ts'))).toBe(true)
  })

  it('documents the message its WebSocket handler answers', async () => {
    const readme = (await project('ws', { type: 'ws' }))('README.md')
    const [request, reply] = [...readme.matchAll(/```json\n([^]*?)```/g)].map((m) =>
      JSON.parse(m[1]),
    )
    expect(request).toEqual({ event: 'message', path: '/echo', data: { text: 'Hello!' }, id: 1 })
    expect(reply).toEqual({ id: 1, data: { echo: { text: 'Hello!' } } })

    const standalone = (await project('ws2', { type: 'ws' }))('src/main.ts')
    const addon = (await project('http-ws', { ws: true }))('src/controllers/ws.controller.ts')
    for (const source of [standalone, addon]) {
      expect(source).toMatch(/@Message\((['"])message\1, \1echo\1\)/)
    }
  })
})
