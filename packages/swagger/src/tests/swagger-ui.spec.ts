import { MoostHttp } from '@moostjs/event-http'
import { clearGlobalWooks, Moost } from 'moost'
import { expect, it } from 'vitest'

import { SwaggerController } from '../swagger.controller'

it('serves every file the UI page links', async () => {
  clearGlobalWooks()
  const app = new Moost()
  const http = new MoostHttp()
  app.adapter(http)
  app.registerControllers(SwaggerController)
  await app.init()
  const page = await (await http.request('/api-docs/'))!.text()
  const files = Array.from(page.matchAll(/(?:href|src)="(?:\.\/)?([^"]+)"/g), ([, file]) => file)
  expect(files).toContain('favicon-32x32.png')
  for (const file of files) {
    const response = await http.request(`/api-docs/${file}`)
    expect([file, response?.status]).toEqual([file, 200])
  }
})
