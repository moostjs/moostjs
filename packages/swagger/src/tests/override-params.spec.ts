// oxlint-disable max-classes-per-file -- base controller + subclass of one scenario
import { Body, MoostHttp, Post, Query } from '@moostjs/event-http'
import { Controller, Inherit, Label, Moost, Param } from 'moost'
import { describe, expect, it } from 'vitest'

import { mapToSwaggerSpec } from '../mapping'

class OrderDto {
  static toJsonSchema() {
    return { type: 'object', properties: { note: { type: 'string' } }, required: ['note'] }
  }
}

@Controller('base-params')
class BaseController {
  @Post('ship/:id')
  ship(@Param('id') id: number, @Body() dto: OrderDto, @Query('dry') dry: boolean): unknown {
    return { id, dto, dry }
  }
}

@Inherit()
@Controller('own-params')
class OwnController extends BaseController {
  @Label('Send')
  override ship(...args: Parameters<BaseController['ship']>) {
    return super.ship(...args)
  }
}

describe('swagger parameters of a decorated override', () => {
  it('are those of the base, body and types included', async () => {
    const app = new Moost()
    app.adapter(new MoostHttp())
    app.registerControllers(BaseController, OwnController)
    await app.init()
    const { paths } = mapToSwaggerSpec(app.getControllersOverview())
    const base = paths['/base-params/ship/{id}'].post
    const own = paths['/own-params/ship/{id}'].post

    expect(own.parameters).toEqual(base.parameters)
    expect(own.parameters).toMatchObject([
      { name: 'id', in: 'path', schema: { type: 'number' } },
      { name: 'dry', in: 'query', schema: { type: 'boolean' } },
    ])
    expect(own.requestBody).toEqual(base.requestBody)
    expect(own.requestBody).toBeDefined()
  })
})
