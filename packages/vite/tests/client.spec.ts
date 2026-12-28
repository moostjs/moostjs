import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { TNewBuildInfo, TWatchBuildOptions } from '../src/client'

/**
 * `@moostjs/vite/client` against stubbed browser globals: `document` and
 * `window` are plain EventTargets, `fetch` answers what `server` holds and
 * `sessionStorage` is a Map. Only `Date` is faked, so promises still settle.
 * Every `page()` is a fresh page load: a fresh copy of the module, the same
 * tab (`sessionStorage` survives).
 */

const T0 = new Date('2026-01-01T00:00:00Z').getTime()
const MINUTE = 60_000
const A = 'aaaaaaaaaaaa'
const B = 'bbbbbbbbbbbb'
const C = 'cccccccccccc'
const FILE_URL = 'https://app.test/moost-build.json'

let watchBuild: typeof import('../src/client').watchBuild
let checkBuild: typeof import('../src/client').checkBuild
let onInstallable: typeof import('../src/client').onInstallable
let startPwa: typeof import('../src/client').startPwa
let server: { id: string; fail?: 'network' | 'status' | 'json' }
let doc: EventTarget & { visibilityState: string; baseURI: string; querySelector: Function }
let win: EventTarget & { location: { reload: ReturnType<typeof vi.fn> } }
let storage: Map<string, string>
/** URLs of the `<link>`s that Vite adds for the chunks of a lazy import. */
let linked: string[]
/** The option `pwa` was on: its worker on the device. */
let pwa: ReturnType<typeof device> | undefined
let fetchMock: ReturnType<typeof vi.fn>
const stops: (() => void)[] = []

/** Loads a page whose `<meta name="moost-build">` holds `meta` (none: `null`). */
async function page(
  meta: Record<string, string> | null = { content: A, 'data-url': '/moost-build.json' },
) {
  doc = Object.assign(new EventTarget(), {
    visibilityState: 'visible',
    baseURI: 'https://app.test/users/42',
    querySelector: (selector: string) =>
      selector === 'meta[name="moost-build"]' && meta
        ? { content: meta.content, dataset: { url: meta['data-url'] } }
        : selector === 'script[data-moost-pwa]' && pwa
          ? {}
          : null,
    querySelectorAll: () => linked.map((href) => ({ href })),
  })
  win = Object.assign(new EventTarget(), { location: { reload: vi.fn() } })
  vi.stubGlobal('document', doc)
  vi.stubGlobal('window', win)
  vi.resetModules()
  ;({ watchBuild, checkBuild, onInstallable, startPwa } = await import('../src/client'))
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)
  server = { id: A }
  storage = new Map()
  linked = []
  pwa = undefined
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
  })
  fetchMock = vi.fn(() =>
    server.fail === 'network'
      ? Promise.reject(new TypeError('Failed to fetch'))
      : Promise.resolve({
          ok: server.fail !== 'status',
          json: () =>
            server.fail === 'json'
              ? Promise.reject(new SyntaxError('Unexpected token < in JSON'))
              : Promise.resolve({ id: server.id }),
        }),
  )
  vi.stubGlobal('fetch', fetchMock)
  await page()
})

afterEach(() => {
  for (const stop of stops.splice(0)) {
    stop()
  }
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/** The service worker of the page; `update()` finds the new version `next`. */
function device() {
  const worker = Object.assign(new EventTarget(), { state: 'installing' })
  const registration = {
    installing: null as typeof worker | null,
    waiting: null,
    update: vi.fn(async () => {
      registration.installing = worker
    }),
  }
  const become = async (state: string) => {
    worker.state = state
    worker.dispatchEvent(new Event('statechange'))
    await settle()
  }
  const serviceWorker = { getRegistration: async () => registration, controller: null as unknown }
  vi.stubGlobal('navigator', { serviceWorker })
  return { registration, become, serviceWorker }
}

/** Lets the pending fetch chain settle (only `Date` is faked). */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const advance = (ms: number) => vi.setSystemTime(Date.now() + ms)

/** The page becomes visible again, then the check (if any) settles. */
async function show() {
  doc.dispatchEvent(new Event('visibilitychange'))
  await settle()
}

async function preloadError() {
  const event = new Event('vite:preloadError', { cancelable: true })
  win.dispatchEvent(event)
  await settle()
  // the import fails in the app as well: it can tell the user what happened
  expect(event.defaultPrevented).toBe(false)
}

function watch(options: Omit<TWatchBuildOptions, 'onNewBuild'> = {}) {
  const calls: { reload: () => boolean; info: TNewBuildInfo }[] = []
  const stop = watchBuild({
    ...options,
    onNewBuild: (reload, info) => calls.push({ reload, info }),
  })
  stops.push(stop)
  return { calls, stop }
}

describe('checkBuild — on demand (a "check for updates" button)', () => {
  it('asks the server at once (no interval, even right after load) and reports both ids', async () => {
    expect(await checkBuild()).toEqual({ current: A, latest: A })
    server.id = B
    expect(await checkBuild()).toEqual({ current: A, latest: B })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock).toHaveBeenCalledWith(FILE_URL, {
      cache: 'no-store',
      signal: expect.any(AbortSignal),
    })
  })

  it('neither reloads nor reports to a running watchBuild (the app decides)', async () => {
    const { calls } = watch()
    server.id = B
    expect(await checkBuild()).toEqual({ current: A, latest: B })
    expect(win.location.reload).not.toHaveBeenCalled()
    expect(storage.size).toBe(0)
    expect(calls).toEqual([])
  })

  it('is null without a build id on the page, outside the browser, and when the request fails', async () => {
    await page(null)
    expect(await checkBuild()).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()

    await page()
    for (const fail of ['network', 'status', 'json'] as const) {
      server = { id: B, fail }
      expect(await checkBuild()).toBeNull()
    }
    server = { id: '' }
    expect(await checkBuild()).toBeNull()

    vi.stubGlobal('document', undefined)
    expect(await checkBuild()).toBeNull()
  })
})

describe('watchBuild — without a build id', () => {
  it('does nothing when the page has no meta (dev server, or a page not built by the plugin)', async () => {
    await page(null)
    const { calls } = watch()
    advance(2 * MINUTE)
    await show()
    win.dispatchEvent(new Event('online'))
    expect(fetchMock).not.toHaveBeenCalled()
    // preload errors are left to the app as well
    await preloadError()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(win.location.reload).not.toHaveBeenCalled()
    expect(calls).toEqual([])
  })

  it('treats a placeholder or malformed id as no build id (HTML captured before the id was written)', async () => {
    for (const content of ['__MOOST_BUILD_ID__', 'ABCDEFABCDEF', 'abc123']) {
      await page({ content, 'data-url': '/moost-build.json' })
      watch()
      advance(MINUTE)
      await show()
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does nothing outside the browser (an SSR render importing the app code)', () => {
    vi.stubGlobal('document', undefined)
    const stop = watchBuild({ onNewBuild: () => {} })
    expect(() => stop()).not.toThrow()
  })
})

describe('watchBuild — checks', () => {
  it('fetches the build file (resolved against the page, never from cache) when the page becomes visible', async () => {
    await page({ content: A, 'data-url': '/app/moost-build.json' })
    watch()
    advance(MINUTE)
    await show()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('https://app.test/app/moost-build.json', {
      cache: 'no-store',
      signal: expect.any(AbortSignal),
    })
  })

  it('checks at most once per interval, the first one an interval after page load (no request storm on tab switching)', async () => {
    watch({ interval: 30_000 })
    advance(10_000)
    await show()
    expect(fetchMock).toHaveBeenCalledTimes(0) // the page was just loaded
    advance(25_000)
    await show()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    advance(20_000)
    await show()
    expect(fetchMock).toHaveBeenCalledTimes(1) // within the interval of the last check
    advance(15_000)
    await show()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('checks when the clock was set back (a negative elapsed time is due, not a long wait)', async () => {
    watch()
    advance(-10 * MINUTE)
    await show()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('checks when the device comes back online, and not while the page is hidden', async () => {
    watch()
    advance(MINUTE)
    doc.visibilityState = 'hidden'
    await show()
    win.dispatchEvent(new Event('online'))
    await settle()
    expect(fetchMock).not.toHaveBeenCalled()
    doc.visibilityState = 'visible'
    win.dispatchEvent(new Event('online'))
    await settle()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('checks when the page is restored from the back/forward cache (pageshow, persisted)', async () => {
    watch()
    advance(MINUTE)
    win.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false })) // a fresh load
    await settle()
    expect(fetchMock).not.toHaveBeenCalled()
    win.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    await settle()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does not call onNewBuild while the server runs the same build', async () => {
    const { calls } = watch()
    advance(MINUTE)
    await show()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(calls).toEqual([])
  })

  it('calls onNewBuild once per new build the server reports', async () => {
    const { calls } = watch()
    server.id = B
    advance(MINUTE)
    await show()
    expect(calls.map((c) => c.info)).toEqual([{ current: A, latest: B }])
    advance(MINUTE)
    await show()
    expect(calls).toHaveLength(1) // the same new build: not again
    server.id = C
    advance(MINUTE)
    await show()
    expect(calls.map((c) => c.info)).toEqual([
      { current: A, latest: B },
      { current: A, latest: C },
    ])
  })

  it("reports a build again after a rollback to the page's own build (A → B → A → B)", async () => {
    const { calls } = watch()
    for (const id of [B, A, B]) {
      server.id = id
      advance(MINUTE)
      await show()
    }
    expect(calls.map((c) => c.info.latest)).toEqual([B, B])
  })

  it('reports an error thrown by onNewBuild (reportError) and keeps watching', async () => {
    const reportError = vi.fn()
    vi.stubGlobal('reportError', reportError)
    const seen: string[] = []
    stops.push(
      watchBuild({
        onNewBuild: (_reload, { latest }) => {
          seen.push(latest)
          throw new Error('app bug')
        },
      }),
    )
    server.id = B
    advance(MINUTE)
    await show() // an unhandled rejection here would fail the run
    expect(reportError).toHaveBeenCalledWith(expect.objectContaining({ message: 'app bug' }))
    server.id = C
    advance(MINUTE)
    await show()
    expect(seen).toEqual([B, C])
  })

  it('ignores an error status or a non-JSON answer (e.g. an old server without the file)', async () => {
    const { calls } = watch()
    server = { id: B, fail: 'status' }
    advance(MINUTE)
    await show()
    server.fail = 'json'
    advance(MINUTE)
    await show()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(calls).toEqual([])
  })

  it('stop() removes the listeners and drops a check still in flight', async () => {
    const { calls, stop } = watch()
    server.id = B
    advance(MINUTE)
    doc.dispatchEvent(new Event('visibilitychange'))
    stop()
    await settle()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(calls).toEqual([])
    advance(MINUTE)
    await show()
    win.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    await settle()
    await preloadError()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('watchBuild — failed requests', () => {
  it('a network error does not count toward the interval: the next trigger (online) checks at once', async () => {
    const { calls } = watch()
    server = { id: B, fail: 'network' }
    advance(MINUTE)
    await show()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    server.fail = undefined
    win.dispatchEvent(new Event('online'))
    await settle()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(calls.map((c) => c.info.latest)).toEqual([B])
  })

  describe('one retry after 5 s (a resumed device often has no network for a few seconds)', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
      vi.setSystemTime(T0)
    })
    const flush = () => vi.advanceTimersByTimeAsync(0)
    const fail = async () => {
      server = { id: B, fail: 'network' }
      advance(MINUTE)
      doc.dispatchEvent(new Event('visibilitychange'))
      await flush()
      expect(fetchMock).toHaveBeenCalledTimes(1)
    }

    it('retries once while the page stays visible', async () => {
      const { calls } = watch()
      await fail()
      await vi.advanceTimersByTimeAsync(4999)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      server.fail = undefined
      await vi.advanceTimersByTimeAsync(1)
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(calls.map((c) => c.info.latest)).toEqual([B])
    })

    it('retries only once', async () => {
      watch()
      await fail()
      await vi.advanceTimersByTimeAsync(5000)
      expect(fetchMock).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(60_000)
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('does not retry once the page is hidden again', async () => {
      watch()
      await fail()
      doc.visibilityState = 'hidden'
      await vi.advanceTimersByTimeAsync(5000)
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('does not retry once watching stopped', async () => {
      const { stop } = watch()
      await fail()
      stop()
      await vi.advanceTimersByTimeAsync(5000)
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })
  })

  it('gives up on a request hung for 10 s (AbortSignal.timeout), so it cannot block later checks', async () => {
    const timeouts: { ms: number; controller: AbortController }[] = []
    vi.stubGlobal('AbortSignal', {
      timeout: (ms: number) => {
        const controller = new AbortController()
        timeouts.push({ ms, controller })
        return controller.signal
      },
    })
    fetchMock.mockImplementationOnce(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new DOMException('The operation timed out.', 'TimeoutError')),
          )
        }),
    )
    const { calls } = watch()
    server.id = B
    advance(MINUTE)
    await show()
    expect(timeouts.map((t) => t.ms)).toEqual([10_000])
    win.dispatchEvent(new Event('online'))
    await settle()
    expect(fetchMock).toHaveBeenCalledTimes(1) // still in flight
    timeouts[0].controller.abort()
    await settle()
    win.dispatchEvent(new Event('online'))
    await settle()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(calls.map((c) => c.info.latest)).toEqual([B])
  })

  it('sends the request without a timeout where AbortSignal.timeout is missing (older browsers)', async () => {
    vi.stubGlobal('AbortSignal', {})
    watch()
    advance(MINUTE)
    await show()
    expect(fetchMock).toHaveBeenCalledWith(FILE_URL, { cache: 'no-store' })
  })
})

describe('watchBuild — reload', () => {
  async function newBuild(options: Omit<TWatchBuildOptions, 'onNewBuild'> = {}) {
    const { calls } = watch(options)
    server.id = B
    advance(MINUTE)
    await show()
    return calls[0].reload
  }

  it('reload() reloads the page and returns true', async () => {
    const reload = await newBuild()
    expect(reload()).toBe(true)
    expect(win.location.reload).toHaveBeenCalledTimes(1)
  })

  it('reloads a tab at most once a minute, across page loads (a broken deploy cannot loop)', async () => {
    const reload = await newBuild()
    expect(reload()).toBe(true)
    // the reloaded page (same tab, same sessionStorage) is told of a new build again at once
    await page()
    const { calls } = watch({ interval: 0 })
    await show()
    const again = calls[0].reload
    expect(again()).toBe(false)
    expect(win.location.reload).not.toHaveBeenCalled()
    advance(MINUTE)
    expect(again()).toBe(true)
    expect(win.location.reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload when sessionStorage is unavailable (no guard, no reload)', async () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('SecurityError')
      },
    })
    const reload = await newBuild()
    expect(reload()).toBe(false)
    expect(win.location.reload).not.toHaveBeenCalled()
  })
})

describe('watchBuild — vite:preloadError (a lazy chunk did not load)', () => {
  const CHUNKS = ['https://app.test/assets/screen.js', 'https://app.test/assets/screen.css']

  it('reloads once when the server answers, also for two errors of one route (JS + CSS)', async () => {
    watch()
    win.dispatchEvent(new Event('vite:preloadError'))
    await preloadError()
    await preloadError()
    expect(win.location.reload).toHaveBeenCalledTimes(1)
  })

  it.each(['network', 'status'] as const)(
    'does not reload while the server is away (%s), and does on the next failure after it is back',
    async (fail) => {
      watch()
      server.fail = fail
      await preloadError()
      expect(win.location.reload).not.toHaveBeenCalled()
      server.fail = undefined
      await preloadError()
      expect(win.location.reload).toHaveBeenCalledTimes(1)
    },
  )

  it('requests the linked chunk files again before the reload (WebKit keeps failed ones over a reload)', async () => {
    linked = CHUNKS
    watch()
    let requested: string[] = []
    win.location.reload.mockImplementation(() => {
      requested = fetchMock.mock.calls.map(([url]) => url)
    })
    await preloadError()
    expect(requested).toEqual([FILE_URL, ...CHUNKS])
  })

  it('reloads although a linked file cannot be fetched (another origin)', async () => {
    linked = CHUNKS
    watch()
    const answer = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation((url: string) =>
      url === FILE_URL ? answer() : Promise.reject(new TypeError('Failed to fetch')),
    )
    await preloadError()
    expect(win.location.reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload when the guard blocks it (the reloaded page fails again)', async () => {
    watch()
    await preloadError()
    await page()
    watch()
    await preloadError()
    expect(win.location.reload).not.toHaveBeenCalled()
  })

  it('shares the guard with reload() from onNewBuild', async () => {
    watch()
    await preloadError()
    await page()
    server.id = B
    const { calls } = watch()
    advance(30_000)
    await preloadError()
    expect(win.location.reload).not.toHaveBeenCalled()
    advance(30_000)
    await show()
    expect(calls[0].reload()).toBe(true)
    expect(win.location.reload).toHaveBeenCalledTimes(1)
  })

  it('does not reload when the watching stops before the server answers', async () => {
    const { stop } = watch()
    win.dispatchEvent(new Event('vite:preloadError'))
    stop()
    await settle()
    expect(win.location.reload).not.toHaveBeenCalled()
  })

  it('reloadOnPreloadError: false leaves preload errors to the app', async () => {
    watch({ reloadOnPreloadError: false })
    await preloadError()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(win.location.reload).not.toHaveBeenCalled()
  })
})

describe('with the option pwa: a reload shows what is on the device', () => {
  it('reports a new build when its files are on the device', async () => {
    pwa = device()
    const { calls } = watch()
    server.id = B
    advance(MINUTE)
    await show()
    expect(pwa.registration.update).toHaveBeenCalledTimes(1)
    await pwa.become('installed')
    expect(calls).toHaveLength(0)
    await pwa.become('activated')
    expect(calls).toMatchObject([{ info: { current: A, latest: B } }])
  })

  it('checks at once when the page came from the device: it can be one version behind', async () => {
    pwa = device()
    pwa.serviceWorker.controller = {}
    server.id = B
    const { calls } = watch()
    await settle()
    await pwa.become('activated')
    expect(calls).toMatchObject([{ info: { current: A, latest: B } }])
    await show()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('loads nothing while the build is the same', async () => {
    pwa = device()
    watch()
    advance(MINUTE)
    await show()
    expect(pwa.registration.update).not.toHaveBeenCalled()
  })

  it('tries again at the next check when the files could not be loaded', async () => {
    pwa = device()
    const { calls } = watch()
    server.id = B
    advance(MINUTE)
    await show()
    await pwa.become('redundant')
    expect(calls).toHaveLength(0)
    expect(await checkBuild()).toBeNull()
    pwa.registration.update.mockImplementation(async () => {
      pwa!.registration.installing = null // the version is there already
    })
    advance(MINUTE)
    await show()
    expect(calls).toHaveLength(1)
  })

  it('checkBuild() resolves when the files are there, so a plain reload shows them', async () => {
    pwa = device()
    server.id = B
    const result = checkBuild()
    await settle()
    await pwa.become('activated')
    expect(await result).toEqual({ current: A, latest: B })
  })

  it('leaves a worker of the app itself alone', async () => {
    const own = device()
    server.id = B
    expect(await checkBuild()).toEqual({ current: A, latest: B })
    expect(own.registration.update).not.toHaveBeenCalled()
  })
})

it('startPwa tells the script of the page, also one that comes later', () => {
  const heard = vi.fn()
  win.addEventListener('moost:start', heard)
  startPwa()
  expect(heard).toHaveBeenCalledTimes(1)
  expect(win).toMatchObject({ __moostStart: true })
})

describe('onInstallable', () => {
  const event = (outcome: string) => ({ prompt: vi.fn(async () => ({ outcome })) })
  const offer = (value: object) => {
    Object.assign(win, { __moostInstall: value })
    win.dispatchEvent(new Event('moost:installable'))
  }

  it('hands over a function that asks the user, whether the offer comes before or after', async () => {
    const offers: (() => Promise<boolean>)[] = []
    stops.push(onInstallable((install) => offers.push(install)))
    expect(offers).toHaveLength(0)
    const first = event('accepted')
    offer(first)
    onInstallable((install) => offers.push(install))
    expect(offers).toHaveLength(2)
    expect(first.prompt).not.toHaveBeenCalled()
    expect(await offers[1]()).toBe(true)
    // the offer of the browser works once
    expect(await offers[0]()).toBe(false)
    expect(first.prompt).toHaveBeenCalledTimes(1)
  })

  it('tells when the user said no, and stops', async () => {
    const callback = vi.fn()
    const stop = onInstallable(callback)
    offer(event('dismissed'))
    expect(await callback.mock.calls[0][0]()).toBe(false)
    stop()
    offer(event('accepted'))
    expect(callback).toHaveBeenCalledTimes(1)
  })
})
