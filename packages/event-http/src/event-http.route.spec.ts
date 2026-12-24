import { Controller, Moost, useControllerContext } from 'moost'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Get, MoostHttp } from './index'

const route = () => useControllerContext().getRoute()

@Controller('todos')
class Todos {
  @Get('')
  list() {
    return route()
  }
  @Get('open/')
  open() {
    return route()
  }
  @Get('dir//')
  dir() {
    return route()
  }
}

@Controller()
class Root {
  @Get('')
  root() {
    return route()
  }
}

// WHY: the start-up log is what people copy a URL from, so it must show the path that answers.
describe('the route of a handler (log and getRoute)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('is the path the router answers', async () => {
    const lines: string[] = []
    vi.spyOn(console, 'info').mockImplementation((...args) => void lines.push(args.join(' ')))
    vi.spyOn(console, 'log').mockImplementation((...args) => void lines.push(args.join(' ')))
    const app = new Moost()
    const http = new MoostHttp()
    app.adapter(http)
    app.registerControllers(Todos, Root)
    await app.init()

    const log = lines.join('\n')
    for (const path of ['/', '/todos', '/todos/open', '/todos/dir/']) {
      expect(log).toContain(`(GET)${path} `)
      const res = await http.fetch(new Request(`http://localhost${path}`))
      expect(await res?.text()).toBe(path)
    }
    expect(await http.fetch(new Request('http://localhost/todos/'))).toBeNull()
  })
})
