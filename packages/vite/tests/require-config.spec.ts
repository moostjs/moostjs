import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { beforeAll, expect, it } from 'vitest'

import { assertFreshBuilds } from './driver-harness'

beforeAll(() => {
  assertFreshBuilds(['moost', 'event-http', 'vite'])
})

/**
 * Without `"type": "module"` Vite loads `vite.config.ts` with `require()`. The plugin has to clean
 * up the DI of the same `moost` that the app imports, else hot reload keeps serving the old code.
 */
it('a required plugin shares its `moost` with an app that imports it', async () => {
  const code = `
    const { moostVite } = require('@moostjs/vite')
    import('moost').then(() => {
      const copies = Object.keys(require.cache).filter((f) => /(moost|event-http)[\\/]dist[\\/]index[.]cjs$/.test(f))
      console.log(JSON.stringify([typeof moostVite, copies]))
    })`
  const { stdout, stderr } = await promisify(execFile)(
    'node',
    ['--input-type=commonjs', '-e', code],
    {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
    },
  )
  expect(JSON.parse(stdout)).toEqual(['function', []])
  expect(stderr).not.toContain('second copy')
})
