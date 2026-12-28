/**
 * The scripts that the option `pwa` writes into the client build. They are plain scripts in
 * template literals, so they hold no backtick, no backslash and no dollar sign before a brace.
 */

/** What the service worker knows about its build (`CONFIG` in the script). */
export interface TWorkerData {
  /** The `base` of Vite, which is the scope of the worker: `/` or `/app/`. */
  scope: string
  /** A hash over the content of all files. */
  buildId: string
  /** The build id in the page (`moost-build.json`), `''` when it has none. */
  page: string
  /**
   * Paths that the app cannot run without; `scope` itself stands for the page. All paths are
   * as in the folder of the build: `/a b@2x.png`.
   */
  keep: string[]
  /** More paths to keep: when one does not load, the server answers it. */
  extra: string[]
  /** Paths of the files that are not kept: the server answers them. */
  others: string[]
  /** The folder of the files with a hash in their name: `/assets/`. */
  assets: string
  /** Mounts below `scope` that always go to the server. */
  online: string[]
}

const WORKER = `
const PREFIX = 'moost-pwa:' + CONFIG.scope + ':'
const CACHE = PREFIX + CONFIG.buildId
const KEEP = new Set([...CONFIG.keep, ...CONFIG.extra])
const OTHERS = new Set(CONFIG.others)

const isOwn = (name) => name.startsWith(PREFIX)

// Browsers write the same address in more than one way: /a@2x.png or /a%402x.png
function pathOf(url) {
  try {
    return decodeURIComponent(url.pathname)
  } catch {
    return url.pathname
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(install())
})

// All files of the app or none: with a missing one it would open as a broken page.
async function install() {
  const old = (await caches.keys()).filter(isOwn)
  const cache = await caches.open(CACHE)
  try {
    await Promise.all([
      ...CONFIG.keep.map((path) => keep(cache, path, old)),
      ...CONFIG.extra.map((path) =>
        keep(cache, path, old).catch((error) => console.warn(error.message)),
      ),
    ])
  } catch (error) {
    await caches.delete(CACHE)
    throw error
  }
  // An open page goes on with its own files (see activate), so nothing has to wait.
  await self.skipWaiting()
}

async function keep(cache, path, old) {
  // a name with a hash never changes its content
  const known = path.startsWith(CONFIG.assets) && (await find(old, path))
  if (known) {
    return cache.put(encodeURI(path), known)
  }
  const response = await fetch(encodeURI(path), { cache: 'reload' })
  const type = response.headers.get('content-type') || ''
  const isPage = path === CONFIG.scope || path.endsWith('.html')
  // The server answers an unknown path with the page: that is a file that is gone.
  if (!response.ok || response.redirected || (!isPage && type.startsWith('text/html'))) {
    throw new Error('Not kept for offline use: ' + path + ' ' + response.status)
  }
  // During a deployment another server, or a cache, can still have the page of the build before.
  if (path === CONFIG.scope && !(await response.clone().text()).includes(CONFIG.page)) {
    throw new Error('Not kept for offline use: ' + path + ' is of another build')
  }
  return cache.put(encodeURI(path), response)
}

async function find(names, path) {
  for (const name of names) {
    const hit = await (await caches.open(name)).match(encodeURI(path), { ignoreVary: true })
    if (hit) {
      return hit
    }
  }
}

// The files of the build before stay: a page that is open can still load its lazy parts.
self.addEventListener('activate', (event) => {
  event.waitUntil(activate())
})

async function activate() {
  const old = (await caches.keys()).filter((name) => isOwn(name) && name !== CACHE)
  await Promise.all(old.slice(0, -1).map((name) => caches.delete(name)))
  await self.clients.claim()
}

// Without respondWith() the browser asks the server, as without a worker.
self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  const path = pathOf(url)
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    request.headers.has('range') ||
    !path.startsWith(CONFIG.scope) ||
    isOnline('/' + path.slice(CONFIG.scope.length)) ||
    OTHERS.has(path)
  ) {
    return
  }
  if (KEEP.has(path)) {
    event.respondWith(answer([CACHE], path, request))
  } else if (request.mode === 'navigate') {
    event.respondWith(answer([CACHE], CONFIG.scope, request))
  } else if (path.startsWith(CONFIG.assets)) {
    event.respondWith(answerOld(path, request))
  }
})

function isOnline(path) {
  return CONFIG.online.some((mount) => path === mount || path.startsWith(mount + '/'))
}

async function answer(names, path, request) {
  // storage can be switched off or cleared
  const hit = await find(names, path).catch(() => undefined)
  return hit || fetch(request)
}

async function answerOld(path, request) {
  const names = await caches.keys().catch(() => [])
  return answer(names.filter(isOwn), path, request)
}
`

const REMOVER = `
const PREFIX = 'moost-pwa:' + CONFIG.scope + ':'

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(remove())
})

async function remove() {
  const names = await caches.keys()
  await Promise.all(
    names.filter((name) => name.startsWith(PREFIX)).map((name) => caches.delete(name)),
  )
  // claimed first: only then the open pages can be loaded again from the server
  await self.clients.claim()
  await self.registration.unregister()
  const pages = await self.clients.matchAll({ type: 'window' })
  await Promise.all(pages.map((page) => page.navigate(page.url).catch(() => {})))
}
`

// Nothing is kept, so that every reload shows the last change.
const DEV = `
self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(forget())
})

async function forget() {
  const names = await caches.keys()
  const own = names.filter((name) => name.startsWith('moost-pwa:' + CONFIG.scope + ':'))
  await Promise.all(own.map((name) => caches.delete(name)))
  await self.clients.claim()
  if (own.length > 0) {
    // The open pages are of a build. Not awaited: they load only once this worker is active.
    const pages = await self.clients.matchAll({ type: 'window' })
    pages.forEach((page) => page.navigate(page.url).catch(() => {}))
  }
}
`

const REGISTER = `
;(() => {
  // Chrome and Edge say once, early, that the app can be installed: see onInstallable()
  addEventListener('beforeinstallprompt', (event) => {
    window.__moostInstall = event
    dispatchEvent(new Event('moost:installable'))
  })
  const workers = navigator.serviceWorker
  if (!workers) {
    return
  }
  const start = async () => {
    try {
      const options = { scope: CONFIG.scope, updateViaCache: 'none' }
      const registration = await workers.register(CONFIG.worker, options)
      const watch = (worker) => {
        let isNew = true
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'redundant' && isNew) {
            console.warn('This version of the app was not kept for offline use: a file did not load.')
          }
          isNew = isNew && worker.state === 'installing'
        })
      }
      watch(registration.installing)
      registration.addEventListener('updatefound', () => watch(registration.installing))
      // The browser looks for a new version by itself, but late. So ask at the start, and when
      // the app is shown again: an installed app stays open for days.
      let last = workers.controller ? 0 : Date.now()
      const look = () => {
        if (document.visibilityState === 'visible' && Date.now() - last > 600000) {
          last = Date.now()
          registration.update().catch(() => {})
        }
      }
      look()
      document.addEventListener('visibilitychange', look)
    } catch (error) {
      console.warn('The app cannot be used offline:', error)
    }
  }
  const begin = async () => {
    const known = CONFIG.manual && (await workers.getRegistration(CONFIG.scope).catch(() => {}))
    const isHere = known?.scope === new URL(CONFIG.scope, location.href).href
    if (!CONFIG.manual || isHere || window.__moostStart) {
      start()
    } else {
      // see startPwa()
      addEventListener('moost:start', start, { once: true })
    }
  }
  if (document.readyState === 'complete') {
    begin()
  } else {
    addEventListener('load', begin)
  }
})()
`

/** The app's part: a mistake in it must not take the rest of the worker, and every update, with it. */
const guarded = (own: string) =>
  own &&
  `
try {
${own}
} catch (error) {
  console.error('The part of the app in this service worker does not start:', error)
}
`

const render = (config: object, code: string) =>
  `// Written by @moostjs/vite (option pwa).\nconst CONFIG = ${JSON.stringify(config)}\n${code}`

/** The service worker: keeps the files of the build on the device. `own` is the app's part. */
export function renderWorker(data: TWorkerData, own = ''): string {
  return render(data, WORKER + guarded(own))
}

/** The worker in development: the app's part alone, and nothing on the device. */
export function renderDevWorker(scope: string, own: string): string {
  return render({ scope }, DEV + guarded(own))
}

/** A worker that takes the files of all builds off the device, and then itself. */
export function renderRemover(scope: string): string {
  return render({ scope }, REMOVER)
}

/** The script in the page that starts the worker. */
export function renderRegister(scope: string, worker: string, manual = false): string {
  return render({ scope, worker, manual: manual || undefined }, REGISTER)
}
