import { clearGlobalWooks, Controller, Moost } from 'moost'
import { expect, it } from 'vitest'

import { Authenticate } from './auth-guard'
import { oneTransport, twoTransports } from './types.artifacts'
import { Get } from './decorators'
import { MoostHttp } from './event-http'

it('hands a guard with several transports the credential the request brings', async () => {
  @Controller()
  class Guarded {
    @Get('one')
    @Authenticate(oneTransport)
    one() {}

    @Get('two')
    @Authenticate(twoTransports)
    two() {}
  }
  clearGlobalWooks()
  const http = new MoostHttp()
  const app = new Moost()
  app.adapter(http)
  app.registerControllers(Guarded)
  await app.init()
  const get = async (path: string, authorization: string) =>
    (await http.request(path, { headers: { authorization } }))!.json()

  expect(await get('/one', 'Bearer abc')).toEqual({ length: 3 })
  expect(await get('/two', 'Bearer abc')).toEqual({ bearer: 3, unsafe: 2 })
  expect(await get('/two', `Basic ${btoa('ann:pw')}`)).toEqual({ basic: 'ann', unsafe: 2 })
})
