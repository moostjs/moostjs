import { createContext, runInContext } from 'node:vm'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderRegister, renderRemover, renderWorker } from '../src/pwa-worker'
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
    runInContext(source, createContext({ self, caches: this.caches, fetch: this.fetch, URL }))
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
    return { install: () => run('install'), activate: () => run('activate'), get, go }
  }

  private log(...call: string[]) {
    this.calls.push(call.join(' '))
  }
}

const data = (over: Partial<TWorkerData> = {}): TWorkerData => ({
  scope: '/',
  buildId: 'one',
  keep: ['/', '/assets/app-1.js', '/logo.svg'],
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
    expect(kept.toSorted()).toEqual(data().keep.toSorted())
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
  async function open(controller: object | null) {
    vi.useFakeTimers({ toFake: ['Date'] })
    const window = new EventTarget()
    const document = Object.assign(new EventTarget(), {
      readyState: 'complete',
      visibilityState: 'visible',
    })
    const update = vi.fn(async () => {})
    const register = vi.fn(async () => ({ update }))
    const context = createContext({
      window,
      document,
      navigator: { serviceWorker: { controller, register } },
      addEventListener: window.addEventListener.bind(window),
      dispatchEvent: window.dispatchEvent.bind(window),
      Date,
      Event,
      console,
    })
    runInContext(renderRegister('/app/', '/app/sw.js'), context)
    await new Promise((resolve) => setTimeout(resolve, 0))
    const show = () => document.dispatchEvent(new Event('visibilitychange'))
    return { window, register, update, show }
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
