import { createEventContext, current } from '@wooksjs/event-core'
import { describe, expect, it } from 'vitest'

import { Controller } from '../decorators'
import { withControllerContext } from '../event-scope'
import { boot, FakeGet, testLogger } from '../tests/fake-route.artifacts'
import {
  getControllerContext,
  setControllerContext,
  useControllerContext,
} from './controller.composable'

@Controller('api')
class ApiController {
  @FakeGet('info')
  info() {
    const api = useControllerContext<ApiController>()
    return {
      self: this,
      lean: getControllerContext<ApiController>(),
      composable: {
        instance: api.getController(),
        method: api.getMethod(),
        route: api.getRoute(),
        prefix: api.getPrefix(),
      },
    }
  }
}

describe('getControllerContext', () => {
  it('reads the record a dispatched handler sees, field by field like useControllerContext()', async () => {
    // WHY: the lean reader is the cheap path for hot callers (permission interceptors, otel);
    // it must report exactly what the composable's getters report inside a routed handler.
    const { call } = await boot(ApiController)
    const { self, lean, composable } = (await call('/api/info')) as ReturnType<
      ApiController['info']
    >
    expect(lean).toEqual(composable)
    expect(lean?.instance).toBe(self)
    expect(lean?.method).toBe('info')
    expect(lean?.route).toBe('/api/info')
    expect(typeof lean?.prefix).toBe('string')
  })

  it('returns undefined without a controller context, where the composable throws', () => {
    // WHY: probes that run before routing (a 404's not_found hook) or outside a handler must get
    // `undefined`, not pay for (or crash on) the composable's "not set" error.
    createEventContext({ logger: testLogger }, () => {
      expect(getControllerContext()).toBeUndefined()
      expect(getControllerContext(current())).toBeUndefined()
      expect(() => useControllerContext().getController()).toThrow(
        'Key "controller.instance" is not set',
      )
    })
  })

  it("reads a withControllerContext() child's own record, with the prefix carried over", () => {
    // WHY: a forked child runs as another controller: the reader must see the child's record
    // (and, through an explicit ctx, the parent's), and report the prefix the same way
    // setControllerContext carries it over: inherited when not given, undefined when never set.
    const parent = { name: 'list controller' }
    const source = { name: 'check controller' }
    createEventContext({ logger: testLogger }, () => {
      const parentCtx = current()
      setControllerContext(parent, 'list' as never, '/api/list', { prefix: '/api' })
      withControllerContext(
        source,
        'check',
        () => {
          expect(getControllerContext()).toEqual({
            instance: source,
            method: 'check',
            route: '/checks',
            prefix: '/api',
          })
          expect(getControllerContext()?.prefix).toBe(useControllerContext().getPrefix())
          expect(getControllerContext(parentCtx)?.instance).toBe(parent)
        },
        { route: '/checks' },
      )
      expect(getControllerContext()?.instance).toBe(parent)
    })
    createEventContext({ logger: testLogger }, () => {
      setControllerContext(parent, 'list' as never, '/list')
      expect(getControllerContext()?.prefix).toBeUndefined()
      expect(() => useControllerContext().getPrefix()).toThrow('Key "controller.prefix" is not set')
    })
  })
})
