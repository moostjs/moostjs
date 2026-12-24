import { execFile } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterAll, beforeAll, expect, it } from 'vitest'

import { assertFreshBuilds } from './driver-harness'

/**
 * `vitest` in a project whose `vite.config` has `moostVite()`: runs a child Vitest against the
 * BUILT plugin — requires `pnpm build vite`.
 */
const ROOT = fileURLToPath(new URL('fixture-tmp-vitest', import.meta.url))
const PLUGIN_URL = new URL('../dist/index.mjs', import.meta.url).href
const VITEST = join(
  dirname(createRequire(import.meta.url).resolve('vitest/package.json')),
  'vitest.mjs',
)

const FILES = {
  'vite.config.mjs': `import { moostVite } from ${JSON.stringify(PLUGIN_URL)}
export default {
  plugins: [moostVite({ entry: '/src/main.ts' })],
  test: { include: ['src/*.check.ts'] },
}
`,
  'tsconfig.json': JSON.stringify({
    compilerOptions: { experimentalDecorators: true, emitDecoratorMetadata: true },
  }),
  'src/main.ts': `throw new Error('the app was booted')
`,
  'src/app.check.ts': `import { Get, MoostHttp } from '@moostjs/event-http'
import { Controller, Moost } from 'moost'
import { expect, it } from 'vitest'

@Controller('x')
class X {
  @Get('y')
  y() {
    return 'z'
  }
}

it('answers', async () => {
  const http = new MoostHttp()
  const app = new Moost()
  app.adapter(http)
  app.registerControllers(X)
  await app.init()
  expect(await (await http.request('/x/y'))!.text()).toBe('z')
})
`,
}

beforeAll(() => {
  assertFreshBuilds(['vite'])
  rmSync(ROOT, { recursive: true, force: true })
  mkdirSync(join(ROOT, 'src'), { recursive: true })
  for (const [file, content] of Object.entries(FILES)) {
    writeFileSync(join(ROOT, file), content)
  }
})
afterAll(() => rmSync(ROOT, { recursive: true, force: true }))

it('runs the tests without booting the app', async () => {
  const { stdout } = await promisify(execFile)('node', [VITEST, 'run', '--root', ROOT], {
    timeout: 60_000,
    env: { ...process.env, NO_COLOR: '1' },
  })
  expect(stdout).toMatch(/Tests\s+1 passed/)
}, 90_000)
