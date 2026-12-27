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

  it('adds the option, the icons and the bar for a new version to an installable app only', async () => {
    const files = ['src/new-version.ts', 'public/icons/192.png', 'public/icons/maskable.png']
    const has = (name: string) => files.map((file) => existsSync(join(dir, name, file)))
    const read = await project('pwa', { type: 'ssr', pwa: true })
    expect(read('vite.config.ts')).toContain("name: 'pwa',")
    expect(read('src/entry-client.ts')).toContain('showNewVersion()')
    expect(has('pwa')).toEqual([true, true, true])
    const quoted = await project('bob', { type: 'ssr', pwa: true, projectName: "Bob's shop" })
    expect(quoted('vite.config.ts')).toContain(`name: "Bob's shop",`)
    // the pictures are copied as they are
    const icon = 'public/icons/512.png'
    expect(readFileSync(join(dir, 'pwa', icon))).toEqual(
      readFileSync(new URL(`../templates/ssr/${icon}`, import.meta.url)),
    )
    const plain = await project('spa', { type: 'ssr' })
    expect(plain('vite.config.ts')).not.toContain('pwa')
    expect(plain('src/entry-client.ts')).not.toContain('showNewVersion')
    expect(has('spa')).toEqual([false, false, false])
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

  it('hydrates only a page that was rendered on the server', async () => {
    const ssr = await project('app-ssr', { type: 'ssr', ssr: true })
    const spa = await project('app-spa', { type: 'ssr', ssr: false })
    expect(ssr('src/app.ts')).toContain('createSSRApp(App)')
    expect(spa('src/app.ts')).toContain('createVueApp(App)')
    expect(spa('src/app.ts')).not.toMatch(/createSSRApp|=IF|=ELSE/)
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

  it('loads moost and wooks from node_modules in a bundled app, and depends on them', async () => {
    const workspace = readFileSync(
      join(import.meta.dirname, '../../../pnpm-workspace.yaml'),
      'utf8',
    )
    for (const [type, imports] of [
      ['cli', ['moost', '@moostjs/event-cli', '@wooksjs/event-cli', '@wooksjs/event-core']],
      ['ws', ['moost', '@moostjs/event-ws', '@wooksjs/event-core']],
    ] as const) {
      const read = await project(`deps-${type}`, { type })
      const [, pattern] = /external: \[\/(.+)\/\]/.exec(read('rolldown.config.ts'))!
      const external = new RegExp(pattern)
      const { dependencies } = JSON.parse(read('package.json')) as Record<string, object>
      for (const name of imports) {
        expect(name).toMatch(external)
        expect(dependencies).toHaveProperty([name])
      }
      expect('src/main.ts').not.toMatch(external)
      expect('./extra').not.toMatch(external)
      // the wooks line this moost is built on
      for (const [name, range] of Object.entries(dependencies) as [string, string][]) {
        if (name.startsWith('@wooksjs/')) {
          const [, line] = new RegExp(`'${name}': (\\^\\d+\\.\\d+\\.)`).exec(workspace)!
          expect(range).toBe(`${line}0`)
        }
      }
    }
  })

  it('has the types of Node.js in every template', async () => {
    const ranges = new Set<unknown>()
    for (const type of ['http', 'cli', 'ws', 'ssr'] as const) {
      const { devDependencies } = JSON.parse(
        (await project(`types-${type}`, { type }))('package.json'),
      )
      ranges.add(devDependencies['@types/node'])
    }
    expect([...ranges]).toEqual([expect.stringMatching(/^\^\d/)])
  })

  it('has scripts that need no particular package manager', async () => {
    for (const type of ['http', 'cli', 'ws', 'ssr'] as const) {
      const { scripts } = JSON.parse((await project(`scripts-${type}`, { type }))('package.json'))
      expect(JSON.stringify(scripts)).not.toMatch(/\b(?:npm|pnpm|yarn) /)
    }
  })

  it('shows CLI examples without the command, which the help puts in front', async () => {
    const main = (await project('examples', { type: 'cli' }))('src/main.ts')
    const examples = [...main.matchAll(/@CliExample\('([^']+)'/g)].map((m) => m[1])
    expect(examples).toEqual(['world', 'world -u'])
  })
})
