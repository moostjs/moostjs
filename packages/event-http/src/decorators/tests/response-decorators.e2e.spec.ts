// oxlint-disable max-classes-per-file -- one controller per subject
import { HttpError } from '@wooksjs/event-http'
import {
  clearGlobalWooks,
  Controller,
  defineBeforeInterceptor,
  defineErrorInterceptor,
  Inject,
  Injectable,
  Intercept,
  Moost,
  Provide,
  TInterceptorPriority,
} from 'moost'
import { beforeAll, describe, expect, it } from 'vitest'

import { MoostHttp } from '../../event-http'
import { Get, Post } from '../http-method.decorator'
import { CookieAttrsRef, CookieRef, HeaderRef, StatusRef } from '../resolve.decorator'
import type { TCookieAttributes } from '../resolve.decorator'
import { SetHeader, SetStatus } from '../set.decorator'

@Injectable('FOR_EVENT')
@Controller('bare')
class BareRefs {
  @StatusRef() status!: number

  @HeaderRef('x-ref') header!: string | undefined

  @CookieRef('session') cookie!: string | undefined

  @CookieAttrsRef('session') attrs!: TCookieAttributes

  @Post('untouched')
  untouched() {
    return 'ok'
  }

  @Post('assigned')
  assigned() {
    this.status = 202
    this.header = 'set'
    this.cookie = 'abc'
    return `${this.status} ${this.header} ${this.cookie}`
  }

  @Post('secured')
  secured() {
    this.attrs = { httpOnly: true, sameSite: 'Strict' }
    this.cookie = 'abc'
    return 'ok'
  }

  @Post('secured-refs')
  securedRefs(
    @CookieAttrsRef('session') attrs: { value: TCookieAttributes },
    @CookieRef('session') cookie: { value: string },
  ) {
    attrs.value = { httpOnly: true, sameSite: 'Strict' }
    cookie.value = 'abc'
    return 'ok'
  }

  @Post('cleared')
  cleared() {
    this.cookie = 'abc'
    this.cookie = undefined
    return 'ok'
  }
}

@Injectable('FOR_EVENT')
@Controller('initial')
class InitialRefs {
  @StatusRef() status = 203

  @HeaderRef('x-ref') header = 'first'

  @CookieRef('session') cookie = ''

  @Get('it')
  it() {
    return 'ok'
  }
}

const hint = (status: number, when?: 'ok' | 'error' | 'always') =>
  SetHeader(`x-${status}`, when ?? 'any', { status, when })

const refuse = defineBeforeInterceptor((reply) => {
  reply(new HttpError(401))
}, TInterceptorPriority.GUARD)

const recover = defineErrorInterceptor((_error, reply) => {
  reply({ recovered: true })
})

@Controller('headers')
@hint(200)
@hint(201)
@hint(204)
@hint(400)
@hint(401)
@hint(418)
@hint(500)
class Headers {
  @Get('ok')
  ok() {
    return 'ok'
  }

  @Post('created')
  created() {
    return 'ok'
  }

  @Get('empty')
  empty() {}

  @SetStatus(418)
  @Get('set')
  set() {
    return 'ok'
  }

  @Get('thrown')
  thrown() {
    throw new HttpError(400)
  }

  @Get('returned')
  returned() {
    return new HttpError(400)
  }

  @Get('crash')
  crash() {
    throw new Error('boom')
  }

  @Intercept(refuse)
  @Get('refused')
  refused() {}

  @Intercept(recover)
  @Get('recovered')
  recovered() {
    throw new HttpError(400)
  }
}

@Controller('when')
class When {
  @hint(400, 'ok')
  @Get('ok')
  ok() {
    throw new HttpError(400)
  }

  @hint(400, 'error')
  @Get('error')
  error() {
    throw new HttpError(400)
  }

  @SetHeader('x-plain', 'yes')
  @SetStatus(202, { force: true })
  @Get('plain')
  plain() {
    throw new HttpError(400)
  }
}

let http: MoostHttp
beforeAll(async () => {
  clearGlobalWooks()
  http = new MoostHttp()
  const app = new Moost()
  app.adapter(http)
  app.registerControllers(BareRefs, InitialRefs, Headers, When)
  await app.init()
})

const request = async (path: string, method = 'GET') => (await http.request(path, { method }))!

describe('response refs on properties', () => {
  it('write nothing without an initial value', async () => {
    const response = await request('/bare/untouched', 'POST')
    expect(response.status).toBe(201)
    expect(response.headers.get('x-ref')).toBeNull()
    expect(response.headers.getSetCookie()).toEqual([])
  })

  it('write what the app assigns', async () => {
    const response = await request('/bare/assigned', 'POST')
    expect(response.status).toBe(202)
    expect(response.headers.get('x-ref')).toBe('set')
    expect(response.headers.getSetCookie()).toEqual(['session=abc'])
    expect(await response.text()).toBe('202 set abc')
    const cleared = await request('/bare/cleared', 'POST')
    expect(cleared.headers.getSetCookie()).toEqual(['session='])
  })

  it.each(['secured', 'secured-refs'])(
    'a value keeps the attributes set before: %s',
    async (path) => {
      const response = await request(`/bare/${path}`, 'POST')
      expect(response.headers.getSetCookie()).toEqual(['session=abc; HttpOnly; SameSite=Strict'])
    },
  )

  it('write an initial value on every response', async () => {
    const response = await request('/initial/it')
    expect(response.status).toBe(203)
    expect(response.headers.get('x-ref')).toBe('first')
    expect(response.headers.getSetCookie()).toEqual(['session='])
  })
})

describe('@SetHeader() with a status', () => {
  it.each([
    ['ok', 'GET', 200],
    ['created', 'POST', 201],
    ['empty', 'GET', 204],
    ['set', 'GET', 418],
    ['thrown', 'GET', 400],
    ['returned', 'GET', 400],
    ['crash', 'GET', 500],
    ['refused', 'GET', 401],
    ['recovered', 'GET', 200],
  ])('%s: only the header of the status that is sent', async (path, method, status) => {
    const response = await request(`/headers/${path}`, method)
    expect(response.status).toBe(status)
    const hints = [...response.headers.keys()].filter((name) => /^x-\d+$/.test(name))
    expect(hints).toEqual([`x-${status}`])
  })

  it('keeps to `when`', async () => {
    const ok = await request('/when/ok')
    expect(ok.headers.get('x-400')).toBeNull()
    const error = await request('/when/error')
    expect(error.headers.get('x-400')).toBe('error')
  })

  it('without a status sets the header of successful responses only, @SetStatus too', async () => {
    const response = await request('/when/plain')
    expect(response.status).toBe(400)
    expect(response.headers.get('x-plain')).toBeNull()
  })
})

it('@Inject() gives a handler parameter the value its controller provides', async () => {
  @Controller('tokens')
  @Provide('greeting', () => 'hello')
  class Tokens {
    @Get('it')
    it(@Inject('greeting') greeting: string) {
      return greeting
    }

    @Get('missing')
    missing(@Inject('nowhere') value: string) {
      return value
    }
  }
  clearGlobalWooks()
  const adapter = new MoostHttp()
  const app = new Moost()
  app.adapter(adapter)
  app.registerControllers(Tokens)
  await app.init()
  const provided = await adapter.request('/tokens/it')
  expect(await provided!.text()).toBe('hello')
  const missing = await adapter.request('/tokens/missing')
  expect(missing!.status).toBe(500)
})
