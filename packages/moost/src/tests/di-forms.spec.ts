// oxlint-disable max-classes-per-file -- one isolated app per test case
import { describe, expect, it, vi } from 'vitest'

import { useControllerContext } from '../composables'
import {
  Const,
  Controller,
  ImportController,
  Inject,
  Injectable,
  InjectFromScope,
  InjectScopeVars,
  MoostInit,
  Optional,
  Pipe,
  Provide,
} from '../decorators'
import { definePipeFn } from '../define'
import { registerEventScope, useScopeId } from '../event-scope'
import { createEventContext, createProvideRegistry } from '../index'
import { defineInfactScope, getMoostInfact } from '../metadata'
import { Moost } from '../moost'
import { TPipePriority } from '../pipes'
import { CycleA } from './circular-a.artifacts'
import { CycleB } from './circular-b.artifacts'

const noop = () => {}
const quiet = { log: noop, info: noop, debug: noop, trace: noop, warn: noop, error: noop }

async function start(app: Moost, ...controllers: Function[]) {
  app.registerControllers(...controllers)
  await app.init()
  return app
}

describe('@Circular() on typed parameters', () => {
  it('resolves a cycle between two files', async () => {
    @Controller()
    class Root {
      constructor(
        public a: CycleA,
        public b: CycleB,
      ) {}
    }
    await start(new Moost({ logger: quiet }), Root)
    const root = await getMoostInfact().get(Root)
    expect([root.a, root.b]).toEqual([expect.any(CycleA), expect.any(CycleB)])
    expect(root.a.b).toBe(root.b)
    expect(root.b.a).toBe(root.a)
    expect([root.a.name, root.a.b.name]).toEqual(['a', 'b'])
  })
})

describe('@InjectFromScope()', () => {
  it('injects into a constructor parameter and a property', async () => {
    defineInfactScope('tenant', { id: 'acme' })

    @Injectable()
    class Tenant {
      constructor(
        @InjectScopeVars('id') public id: string,
        @Inject('region') public region: string,
      ) {}
    }

    @Controller()
    class Billing {
      @InjectFromScope('tenant')
      prop!: Tenant

      constructor(@InjectFromScope('tenant') public param: Tenant) {}
    }
    const app = new Moost({ logger: quiet })
    app.setProvideRegistry(createProvideRegistry(['region', () => 'eu']))
    await start(app, Billing)
    const billing = await getMoostInfact().get(Billing)
    expect(billing.param).toMatchObject({ id: 'acme', region: 'eu' })
    expect(billing.prop).toBe(billing.param)
  })
})

describe('@Inject() on method parameters', () => {
  class Token {}

  it('gives a @MoostInit hook the provided values', async () => {
    const seen: unknown[] = []
    const factory = vi.fn(() => ({ url: 'db' }))

    @Controller()
    @Provide(Token, () => 'class token')
    class Boot {
      constructor(@Inject('config') public config: object) {}

      @MoostInit()
      boot(
        @Inject('config') config: object,
        @Inject('later') later: string,
        @Inject(Token) token: string,
        @Optional() @Inject('missing') missing?: string,
      ) {
        seen.push(config === this.config, later, token, missing)
      }
    }
    const app = new Moost({ logger: quiet })
    app.setProvideRegistry(
      createProvideRegistry(['config', factory], ['later', async () => 'awaited']),
    )
    await start(app, Boot)
    expect(seen).toEqual([true, 'awaited', 'class token', undefined])
    expect(factory).toHaveBeenCalledTimes(1)
  })

  it('fails init() when nothing provides the token', async () => {
    @Controller()
    class Boot {
      @MoostInit()
      boot(@Inject('nowhere') _value: string) {}
    }
    await expect(start(new Moost({ logger: quiet }), Boot)).rejects.toThrow('nowhere')
  })
})

describe('@Pipe() on a constructor parameter', () => {
  it('runs with the pipes of the class and the app, by priority', async () => {
    const add = (suffix: string) => definePipeFn((value) => `${value as string}${suffix}`)

    @Controller()
    @Pipe(add(' class'), TPipePriority.AFTER_TRANSFORM)
    class Piped {
      constructor(
        @Pipe(add(' own')) @Const('value') public own: string,
        @Const('value') public plain: string,
      ) {}
    }
    const app = new Moost({ logger: quiet })
    app.applyGlobalPipes({ handler: add(' app'), priority: TPipePriority.AFTER_VALIDATE })
    await start(app, Piped)
    const { own, plain } = await getMoostInfact().get(Piped)
    expect([own, plain]).toEqual(['value own class app', 'value class app'])
  })
})

describe('getPrefix()', () => {
  it('has single slashes however the controller is mounted', async () => {
    const prefixes: Record<string, string> = {}

    @Controller('leaf')
    class Leaf {
      @MoostInit()
      init() {
        prefixes.leaf = useControllerContext().getPrefix()
      }
    }
    @Controller()
    @ImportController(Leaf)
    class Middle {}

    @Controller('users')
    class Users {
      @MoostInit()
      init() {
        prefixes.users = useControllerContext().getPrefix()
      }
    }
    @ImportController('v1', Users)
    @ImportController(Middle)
    class App extends Moost {}

    const app = await start(new App({ logger: quiet }))
    expect(prefixes).toEqual({ users: '/v1', leaf: '/leaf' })
    const computed = app.getControllersOverview().map((c) => c.computedPrefix)
    expect(computed.filter((prefix) => prefix.includes('//'))).toEqual([])
  })

  it.each(['api/v1', '/api/v1', '/api/v1/'])(
    'starts with a slash under globalPrefix %s',
    async (globalPrefix) => {
      let prefix = ''
      @Controller('orders')
      class Orders {
        @MoostInit()
        init() {
          prefix = useControllerContext().getPrefix()
        }
      }
      const app = await start(new Moost({ logger: quiet, globalPrefix }), Orders)
      expect(prefix).toBe('/api/v1/orders')
      expect(app.getControllersOverview().map((c) => c.computedPrefix)).toContain('/api/v1/orders')
    },
  )
})

describe('a SINGLETON created during an event', () => {
  @Injectable('FOR_EVENT')
  class PerEvent {}

  @Injectable()
  class Kept {
    constructor(public dep: PerEvent) {}
  }

  @Injectable('FOR_EVENT')
  class Fresh {
    constructor(public dep: PerEvent) {}
  }

  it('warns once that it keeps its FOR_EVENT dependency', async () => {
    const warn = vi.fn()
    const event = (type: new (dep: PerEvent) => { dep: PerEvent }) =>
      createEventContext({ logger: { ...quiet, warn } as never }, async () => {
        const release = registerEventScope(useScopeId())
        try {
          const { dep } = await getMoostInfact().get(type)
          return dep
        } finally {
          release()
        }
      })
    expect(await event(Fresh)).not.toBe(await event(Fresh))
    expect(warn).not.toHaveBeenCalled()

    expect(await event(Kept)).toBe(await event(Kept))
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0][0]).toMatch(/Kept.*SINGLETON.*FOR_EVENT "PerEvent"/)
  })
})
