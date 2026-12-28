import { createContext, runInContext } from 'node:vm'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderDevWorker, renderRegister, renderRemover, renderWorker } from '../src/pwa-worker'
import type { TWorkerData } from '../src/pwa-worker'

/** The scripts as a browser runs them: `self`, `caches` and `fetch` are stand-ins. */

const ORIGIN = 'https://app.test'

interface TAnswer {
  status?: number
  redirected?: boolean
  type?: string
}

class Device {
  readonly stores = new Map<string, Map<string, string>>()
  /** What the server was asked for. */
  readonly asked: string[] = []
  readonly calls: string[] = []
  server: (path: string) => TAnswer & { body: string } = (path) => ({ body: `server ${path}` })
  broken = false

  private caches = {
    keys: async () => {
      if (this.broken) {
        throw new Error('storage is off')
      }
      return [...this.stores.keys()]
    },
    delete: async (name: string) => this.stores.delete(name),
    open: async (name: string) => {
      if (this.broken) {
        throw new Error('storage is off')
      }
      const store = this.stores.get(name) ?? new Map<string, string>()
      this.stores.set(name, store)
      return {
        match: async (path: string) => (store.has(path) ? { body: store.get(path) } : undefined),
        put: async (path: string, answer: { body: string }) => void store.set(path, answer.body),
      }
    },
  }

  private fetch = async (input: string | { url: string }) => {
    const path = typeof input === 'string' ? input : input.url.slice(ORIGIN.length)
    this.asked.push(path)
    const { body, status = 200, redirected = false, type = '' } = this.server(path)
    const isPage = path.endsWith('/') || path.endsWith('.html')
    const contentType = type || (isPage ? 'text/html' : 'text/plain')
    return {
      body,
      status,
      redirected,
      ok: status < 300,
      clone: () => ({ text: async () => body }),
      headers: new Headers({ 'content-type': contentType }),
    }
  }

  /** Starts a worker and gives its events. */
  start(source: string) {
    const listeners: Record<string, (event: any) => void> = {}
    const page = { url: `${ORIGIN}/orders`, navigate: async (url: string) => this.log('load', url) }
    const self = {
      location: new URL(ORIGIN),
      addEventListener: (type: string, listener: (event: any) => void) => {
        listeners[type] = listener
      },
      skipWaiting: async () => this.log('skipWaiting'),
      clients: { claim: async () => this.log('claim'), matchAll: async () => [page] },
      registration: { unregister: async () => this.log('unregister') },
    }
    const console = {
      warn: (text: string) => this.log('warn', text),
      error: (text: string) => this.log('error', text),
    }
    runInContext(
      source,
      createContext({ self, caches: this.caches, fetch: this.fetch, URL, console }),
    )
    const run = async (type: string) => {
      let done: Promise<void> | undefined
      listeners[type]({ waitUntil: (promise: Promise<void>) => (done = promise) })
      await done
    }
    /** What the page gets, or `browser` when the worker leaves the request alone. */
    const get = async (path: string, init: Record<string, any> = {}) => {
      let answer: Promise<{ body: string }> | undefined
      const url = path.startsWith('http') ? path : ORIGIN + path
      const request = { url, method: 'GET', mode: 'no-cors', headers: new Headers(), ...init }
      listeners.fetch?.({ request, respondWith: (promise: any) => (answer = promise) })
      const response = await answer
      return response ? response.body : 'browser'
    }
    const go = (path: string) => get(path, { mode: 'navigate' })
    return { run, install: () => run('install'), activate: () => run('activate'), get, go }
  }

  private log(...call: string[]) {
    this.calls.push(call.join(' '))
  }
}

const data = (over: Partial<TWorkerData> = {}): TWorkerData => ({
  scope: '/',
  buildId: 'one',
  page: '',
  keep: ['/', '/assets/app-1.js'],
  extra: ['/logo.svg'],
  others: ['/moost-build.json', '/film.mp4'],
  assets: '/assets/',
  online: ['/api', '/.well-known', '/invoice.pdf'],
  ...over,
})

async function installed(device = new Device(), over: Partial<TWorkerData> = {}) {
  const worker = device.start(renderWorker(data(over)))
  await worker.install()
  await worker.activate()
  device.asked.length = 0
  return worker
}

describe('install', () => {
  it('keeps all files, then takes over', async () => {
    const device = new Device()
    await installed(device)
    const kept = [...device.stores.get('moost-pwa:/:one')!.keys()]
    expect(kept.toSorted()).toEqual([...data().keep, ...data().extra].toSorted())
    expect(device.calls).toEqual(['skipWaiting', 'claim'])
  })

  it.each<[string, TAnswer]>([
    ['a missing file', { status: 404 }],
    ['a page in place of a file that is gone', { type: 'text/html; charset=utf-8' }],
    ['a way to another address, such as a sign-in', { redirected: true }],
  ])('refuses %s, and keeps the old build', async (_, answer) => {
    const device = new Device()
    const old = await installed(device)
    device.server = (path) =>
      path === '/assets/app-2.js' ? { body: '', ...answer } : { body: `new ${path}` }
    const next = data({ buildId: 'two', keep: ['/', '/assets/app-2.js'] })
    await expect(device.start(renderWorker(next)).install()).rejects.toThrow('/assets/app-2.js')
    expect([...device.stores.keys()]).toEqual(['moost-pwa:/:one'])
    expect(await old.go('/')).toBe('server /')
  })

  it('refuses the page of another build: a server that is not replaced yet still has it', async () => {
    const device = new Device()
    const old = await installed(device)
    const next = renderWorker(data({ buildId: 'two', page: 'id-two' }))
    await expect(device.start(next).install()).rejects.toThrow('/ is of another build')
    expect(await old.go('/')).toBe('server /')
    device.server = () => ({ body: '<meta content="id-two">' })
    const worker = device.start(next)
    await worker.install()
    expect(await worker.go('/orders')).toBe('<meta content="id-two">')
  })

  it('goes on without a file that the app can do without', async () => {
    const device = new Device()
    device.server = (path) => ({ body: path, status: path === '/logo.svg' ? 404 : 200 })
    const worker = await installed(device)
    expect(device.calls[0]).toBe('warn Not kept for offline use: /logo.svg 404')
    expect(await worker.go('/')).toBe('/')
    expect(await worker.get('/logo.svg')).toBe('/logo.svg')
    expect(device.asked).toEqual(['/logo.svg'])
  })

  it('knows a file under every way to write its name', async () => {
    const device = new Device()
    const names = ['/logo@2x.png', '/[id] photo.png', '/a+b&c.txt', '/ä 100%.txt']
    const worker = await installed(device, { extra: names, others: ['/a#b.txt'] })
    for (const name of names) {
      const full = name.split('/').map(encodeURIComponent).join('/')
      for (const path of [encodeURI(name), full]) {
        expect(await worker.get(path)).toBe(`server ${encodeURI(name)}`)
      }
    }
    expect(await worker.get('/[id]%20photo.png')).toBe('server /%5Bid%5D%20photo.png')
    expect(device.asked).toEqual([])
    expect(await worker.go('/a%23b.txt')).toBe('browser')
    expect(await worker.go('/%E0%A4%A')).toBe('server /')
  })

  it('loads a file with a hash in its name only once, and every other file again', async () => {
    const device = new Device()
    await installed(device)
    device.server = (path) => ({ body: `new ${path}` })
    const next = device.start(renderWorker(data({ buildId: 'two' })))
    await next.install()
    expect(device.asked).toEqual(['/', '/logo.svg'])
    expect(await next.get('/assets/app-1.js')).toBe('server /assets/app-1.js')
    expect(await next.go('/')).toBe('new /')
  })
})

describe('activate', () => {
  it('keeps the files of the build before for open pages, and nothing older', async () => {
    const device = new Device()
    device.stores.set('of-the-app', new Map())
    device.stores.set('moost-pwa:/admin/:x', new Map())
    await installed(device)
    await installed(device, { buildId: 'two', keep: ['/', '/assets/app-2.js'] })
    const worker = await installed(device, { buildId: 'three', keep: ['/', '/assets/app-3.js'] })
    expect([...device.stores.keys()]).toEqual([
      'of-the-app',
      'moost-pwa:/admin/:x',
      'moost-pwa:/:two',
      'moost-pwa:/:three',
    ])
    expect(await worker.get('/assets/app-2.js')).toBe('server /assets/app-2.js')
    expect(device.asked).toEqual([])
    expect(await worker.get('/assets/app-1.js')).toBe('server /assets/app-1.js')
    expect(device.asked).toEqual(['/assets/app-1.js'])
  })
})

describe('requests', () => {
  it('opens every page of the app, and its files, without the server', async () => {
    const device = new Device()
    const worker = await installed(device)
    for (const path of ['/', '/orders/42?tab=items', '/index.html', '/apis']) {
      expect(await worker.go(path)).toBe('server /')
    }
    expect(await worker.get('/logo.svg?v=2')).toBe('server /logo.svg')
    expect(device.asked).toEqual([])
  })

  it('leaves everything else to the browser', async () => {
    const worker = await installed()
    for (const path of ['/api', '/api/orders?$limit=1', '/.well-known/x', '/invoice.pdf']) {
      expect(await worker.get(path)).toBe('browser')
      expect(await worker.go(path)).toBe('browser')
    }
    expect(await worker.go('/film.mp4')).toBe('browser')
    expect(await worker.get('/moost-build.json')).toBe('browser')
    expect(await worker.get('/unknown.json')).toBe('browser')
    expect(await worker.get('https://cdn.test/logo.svg')).toBe('browser')
    expect(await worker.get('/', { method: 'POST', mode: 'navigate' })).toBe('browser')
    const headers = new Headers({ range: 'bytes=0-1' })
    expect(await worker.get('/logo.svg', { headers })).toBe('browser')
  })

  it('works below a base', async () => {
    const worker = await installed(new Device(), {
      scope: '/app/',
      keep: ['/app/', '/app/assets/app-1.js'],
      extra: [],
      assets: '/app/assets/',
    })
    expect(await worker.go('/app/orders')).toBe('server /app/')
    expect(await worker.get('/app/api/orders')).toBe('browser')
    expect(await worker.go('/other')).toBe('browser')
  })

  it('asks the server when the storage is off or was cleared', async () => {
    const device = new Device()
    const worker = await installed(device)
    device.stores.clear()
    expect(await worker.go('/orders')).toBe('server /orders')
    device.broken = true
    expect(await worker.get('/logo.svg')).toBe('server /logo.svg')
    expect(await worker.get('/assets/old-1.js')).toBe('server /assets/old-1.js')
  })
})

describe('the part of the app', () => {
  const PUSH = "self.addEventListener('push', (event) => event.waitUntil(self.clients.claim()))"

  it('runs next to ours', async () => {
    const device = new Device()
    const worker = device.start(renderWorker(data(), PUSH))
    await worker.install()
    await worker.activate()
    device.calls.length = 0
    await worker.run('push')
    expect(device.calls).toEqual(['claim'])
    expect(await worker.go('/orders')).toBe('server /')
  })

  it('a mistake in it stops neither the app nor its updates', async () => {
    const device = new Device()
    const worker = device.start(renderWorker(data(), 'gone.start()'))
    expect(device.calls[0]).toMatch(/^error The part of the app/)
    await worker.install()
    await worker.activate()
    expect(await worker.go('/orders')).toBe('server /')
  })

  it('is alone in development, and what a build has kept is deleted', async () => {
    const device = new Device()
    device.stores.set('of-the-app', new Map())
    await installed(device)
    device.stores.set('moost-pwa:/admin/:one', new Map())
    device.calls.length = 0
    const worker = device.start(renderDevWorker('/', PUSH))
    await worker.install()
    await worker.activate()
    expect([...device.stores.keys()]).toEqual(['of-the-app', 'moost-pwa:/admin/:one'])
    // the open page of the build is loaded again
    expect(device.calls).toEqual(['skipWaiting', 'claim', `load ${ORIGIN}/orders`])
    device.calls.length = 0
    await worker.activate()
    expect(device.calls).toEqual(['claim'])
    device.calls.length = 0
    await worker.run('push')
    expect(device.calls).toEqual(['claim'])
    expect(await worker.go('/orders')).toBe('browser')
  })
})

it('the remover deletes the files, then itself, and loads the open pages again', async () => {
  const device = new Device()
  device.stores.set('of-the-app', new Map())
  await installed(device)
  device.calls.length = 0
  const remover = device.start(renderRemover('/'))
  await remover.install()
  await remover.activate()
  expect([...device.stores.keys()]).toEqual(['of-the-app'])
  expect(device.calls).toEqual(['skipWaiting', 'claim', 'unregister', `load ${ORIGIN}/orders`])
  expect(await remover.go('/')).toBe('browser')
})

describe('the script in the page', () => {
  afterEach(() => vi.useRealTimers())

  /** Runs the script in a page; `controller`: the app is on the device already. */
  async function open(
    controller: object | null,
    { manual = false, known = '', asked = false } = {},
  ) {
    vi.useFakeTimers({ toFake: ['Date'] })
    const window = Object.assign(new EventTarget(), { __moostStart: asked })
    const document = Object.assign(new EventTarget(), {
      readyState: 'complete',
      visibilityState: 'visible',
    })
    const update = vi.fn(async () => {})
    const installing = Object.assign(new EventTarget(), { state: 'installing' })
    const registration = Object.assign(new EventTarget(), { update, installing })
    const register = vi.fn(async () => registration)
    const warn = vi.fn()
    const context = createContext({
      window,
      document,
      location: new URL(`${ORIGIN}/app/orders`),
      URL,
      navigator: {
        serviceWorker: {
          controller,
          register,
          getRegistration: async () => (known ? { scope: ORIGIN + known } : undefined),
        },
      },
      addEventListener: window.addEventListener.bind(window),
      dispatchEvent: window.dispatchEvent.bind(window),
      Date,
      Event,
      console: { warn },
    })
    runInContext(renderRegister('/app/', '/app/sw.js', manual), context)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const show = () => document.dispatchEvent(new Event('visibilitychange'))
    const become = (state: string) => {
      installing.state = state
      installing.dispatchEvent(new Event('statechange'))
    }
    return { window, register, update, show, become, warn }
  }

  it('starts the worker, and looks for a new version at the start and when the app is shown', async () => {
    const { register, update, show } = await open({})
    expect(register).toHaveBeenCalledWith('/app/sw.js', { scope: '/app/', updateViaCache: 'none' })
    expect(update).toHaveBeenCalledTimes(1)
    show()
    expect(update).toHaveBeenCalledTimes(1)
    vi.setSystemTime(Date.now() + 600_001)
    show()
    expect(update).toHaveBeenCalledTimes(2)
  })

  it('manual: waits for the page, and goes on where the app is on the device already', async () => {
    const { window, register } = await open(null, { manual: true })
    expect(register).not.toHaveBeenCalled()
    window.dispatchEvent(new Event('moost:start'))
    window.dispatchEvent(new Event('moost:start'))
    expect(register).toHaveBeenCalledTimes(1)

    const installed = await open({}, { manual: true, known: '/app/' })
    expect(installed.register).toHaveBeenCalledTimes(1)
    // startPwa() came before this script
    const called = await open(null, { manual: true, asked: true })
    expect(called.register).toHaveBeenCalledTimes(1)
    // the worker of another app above this one
    const above = await open({}, { manual: true, known: '/' })
    expect(above.register).not.toHaveBeenCalled()
  })

  it('says in the console when a version could not be kept', async () => {
    const failed = await open(null)
    failed.become('redundant')
    expect(failed.warn).toHaveBeenCalledTimes(1)
    const replaced = await open(null)
    replaced.become('installed')
    replaced.become('activated')
    replaced.become('redundant')
    expect(replaced.warn).not.toHaveBeenCalled()
  })

  it('has nothing to look for at the first visit', async () => {
    const { update } = await open(null)
    expect(update).not.toHaveBeenCalled()
  })

  it('keeps the offer of the browser to install the app', async () => {
    const { window } = await open(null)
    const told = vi.fn()
    window.addEventListener('moost:installable', told)
    const offer = new Event('beforeinstallprompt')
    window.dispatchEvent(offer)
    expect(told).toHaveBeenCalledTimes(1)
    expect((window as { __moostInstall?: Event }).__moostInstall).toBe(offer)
  })
})
