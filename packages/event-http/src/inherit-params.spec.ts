import {
  Controller,
  defineBeforeInterceptor,
  definePipeFn,
  getMoostInfact,
  Inherit,
  Intercept,
  Moost,
  Param,
  TInterceptorPriority,
  TPipePriority,
} from 'moost'
import { beforeAll, describe, expect, it } from 'vitest'

import { Body, HttpError, MoostHttp, Post } from './index'

// WHY: a guard put on an override switched off the validation of the body. The override got the
// type `Object` for it, or no body at all, and the answer was a 2xx.

class Dto {
  note = ''

  static check(value: unknown) {
    if (typeof (value as Dto | undefined)?.note !== 'string') {
      throw new HttpError(400, 'note must be a text')
    }
  }
}

/** Validates by the type of the parameter, like the validator pipes of the ecosystem. */
const validate = definePipeFn((value, metas) => {
  ;(metas.targetMeta?.type as unknown as Partial<typeof Dto> | undefined)?.check?.(value)
  return value
}, TPipePriority.VALIDATE)

let guarded = 0
const guard = Intercept(
  defineBeforeInterceptor(() => {
    guarded++
  }, TInterceptorPriority.GUARD),
)

class Base {
  @Post('first')
  first(@Body() dto: Dto): unknown {
    return { dto }
  }

  @Post('second/:id')
  second(@Param('id') id: string, @Body() dto: Dto): unknown {
    return { id, dto }
  }
}

@Inherit()
@Controller('rest')
class Rest extends Base {
  @guard
  override first(...args: Parameters<Base['first']>) {
    return super.first(...args)
  }

  @guard
  override second(...args: Parameters<Base['second']>) {
    return super.second(...args)
  }
}

@Inherit()
@Controller('named')
class Named extends Base {
  @guard
  override first(dto: any) {
    return super.first(dto)
  }

  @guard
  override second(id: string, dto: { note: string }) {
    return super.second(id, dto)
  }
}

@Inherit()
@Controller('last')
class Last extends Rest {
  @guard
  override first(...args: Parameters<Base['first']>) {
    return super.first(...args)
  }
}

describe('an override with a guard of its own', () => {
  const http = new MoostHttp()

  beforeAll(async () => {
    getMoostInfact()._cleanup()
    const app = new Moost()
    app.adapter(http)
    app.applyGlobalPipes(validate)
    app.registerControllers(Rest, Named, Last)
    await app.init()
  })

  it.each(['rest', 'named', 'last'])('still checks and gets the body (%s)', async (prefix) => {
    const post = async (path: string, body: unknown) => {
      const response = await http.request(`/${prefix}/${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      return [response?.status, await response?.json()]
    }
    const refused = [400, { message: 'note must be a text' }]
    guarded = 0

    expect(await post('first', { note: 1 })).toMatchObject(refused)
    expect(await post('second/7', { note: 1 })).toMatchObject(refused)
    expect(await post('first', { note: 'n' })).toEqual([201, { dto: { note: 'n' } }])
    expect(await post('second/7', { note: 'n' })).toEqual([201, { id: '7', dto: { note: 'n' } }])
    expect(guarded).toBe(4)
  })
})
