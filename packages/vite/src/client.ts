/**
 * `@moostjs/vite/client` — browser helper: notices that the server runs a newer
 * build of the app than the open page. Browser-only, imports nothing.
 */

/** The page's build id and the server's: what `checkBuild()` resolves and `onNewBuild` gets. */
export interface TNewBuildInfo {
  /** Build id of the open page. */
  current: string
  /** Build id the server reports. */
  latest: string
}

export interface TWatchBuildOptions {
  /**
   * Called when the server reports a build other than the page's, once per new
   * build. Decide when to switch: call `reload()` at once, or keep it and call
   * it later (e.g. on the next route change, once nothing is being edited).
   * `reload()` reloads the page and returns `true`, or returns `false` without
   * reloading when this tab already reloaded through `watchBuild()` less than a
   * minute ago (or `sessionStorage` is unavailable), so a broken deploy cannot
   * cause a reload loop.
   */
  onNewBuild: (reload: () => boolean, info: TNewBuildInfo) => void
  /**
   * Minimum time between two checks, in milliseconds. A check runs when the
   * page becomes visible again, is restored from the back/forward cache, or the
   * device comes back online. Default: `60000`.
   */
  interval?: number
  /**
   * Reload the page (with the same once-a-minute guard) when a lazily loaded
   * chunk fails to load (`vite:preloadError`): a deploy removed the files of the
   * build the page runs, or the connection was lost, after which a browser never
   * requests the chunk again. The page reloads only when the server answers, so
   * a page without a connection stays usable. The `import()` fails in the app as
   * well. Default: `true`.
   */
  reloadOnPreloadError?: boolean
}

const META_SELECTOR = 'meta[name="moost-build"]'
/** A build id as `vite build` writes it; anything else (e.g. a placeholder) is no id. */
const BUILD_ID_RE = /^[\da-f]{12}$/
const RELOAD_KEY = 'moost-build:reloaded-at'
const RELOAD_GUARD_MS = 60_000
const FETCH_TIMEOUT_MS = 10_000
/** A network error right after a resume is common (radio still waking up): one retry. */
const RETRY_MS = 5000

/** Set once this page started reloading: lives exactly as long as the page. */
let reloading = false

/** Reloads the page unless this tab did so less than a minute ago. */
function reloadPage(): boolean {
  if (reloading) {
    return true
  }
  try {
    const now = Date.now()
    const last = Number(sessionStorage.getItem(RELOAD_KEY))
    if (now >= last && now - last < RELOAD_GUARD_MS) {
      return false
    }
    sessionStorage.setItem(RELOAD_KEY, String(now))
    reloading = true
    window.location.reload()
    return true
  } catch {
    return false
  }
}

const noop = () => {}

/** The page's own build id and the absolute URL of the server's build file; none without an id. */
function pageBuild(): { current: string; url: string } | undefined {
  if (typeof document === 'undefined') {
    return undefined
  }
  const meta = document.querySelector<HTMLMetaElement>(META_SELECTOR)
  const current = meta?.content
  const src = meta?.dataset.url
  if (!current || !BUILD_ID_RE.test(current) || !src) {
    return undefined
  }
  return { current, url: new URL(src, document.baseURI).href }
}

/** A request hung on a dead connection gives up instead of hanging forever. */
function fetchInit(init: RequestInit = {}): RequestInit {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    init.signal = AbortSignal.timeout(FETCH_TIMEOUT_MS)
  }
  return init
}

/** Requests the server's build file, never from cache. */
function requestBuildFile(url: string): Promise<Response> {
  return fetch(url, fetchInit({ cache: 'no-store' }))
}

/**
 * Requests every file that the page links for its chunks once more. WebKit keeps
 * a failed preload even over a reload, until the file is fetched again.
 */
async function refetchLinkedFiles(): Promise<void> {
  const links = document.querySelectorAll<HTMLLinkElement>(
    'link[rel="modulepreload"], link[rel="stylesheet"]',
  )
  // a file that is gone (404) or on another origin does not matter: the reload follows
  await Promise.allSettled([...links].map(({ href }) => fetch(href, fetchInit())))
}

const hasPwaScript = () => document.querySelector('script[data-moost-pwa]') !== null

/** How long a new version may take to load; after that the next check tries again. */
const LOAD_TIMEOUT_MS = 60_000

/**
 * With the option `pwa` a reload shows the version that is on the device. Loads the server's
 * version onto it; `false` when that failed.
 */
async function loadNewVersion(): Promise<boolean> {
  if (!hasPwaScript() || !navigator.serviceWorker) {
    return true
  }
  try {
    const registration = await navigator.serviceWorker.getRegistration()
    if (!registration) {
      return true
    }
    await registration.update()
    const worker = registration.installing ?? registration.waiting
    return !worker || (await isActivated(worker))
  } catch {
    return false
  }
}

function isActivated(worker: ServiceWorker): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, LOAD_TIMEOUT_MS, false)
    const onChange = () => {
      if (worker.state === 'activated' || worker.state === 'redundant') {
        clearTimeout(timer)
        worker.removeEventListener('statechange', onChange)
        resolve(worker.state === 'activated')
      }
    }
    worker.addEventListener('statechange', onChange)
    onChange()
  })
}

/** The build id in the server's answer; none for an error status or an answer without one. */
async function readBuildId(res: Response): Promise<string | undefined> {
  if (!res.ok) {
    return undefined
  }
  const data: unknown = await res.json()
  const id = (data as { id?: unknown } | null)?.id
  return typeof id === 'string' && id ? id : undefined
}

/**
 * Asks the server now which build it runs, e.g. for a "check for updates"
 * button. Resolves `{ current, latest }` (the same id twice when the page is up
 * to date), or `null` when that is unknown: the page has no build id (dev, the
 * server, a page not built by `@moostjs/vite`), or the request failed (network
 * error, 10 s timeout, error status, an answer without an id). Never rejects.
 *
 * It neither reloads nor calls the `onNewBuild` of a running `watchBuild()`:
 * on a new build, reload yourself (`location.reload()`). With the option `pwa` it resolves
 * when the new version is on the device, or `null` when that failed.
 */
export async function checkBuild(): Promise<TNewBuildInfo | null> {
  const page = pageBuild()
  if (!page) {
    return null
  }
  try {
    const latest = await readBuildId(await requestBuildFile(page.url))
    if (!latest || (latest !== page.current && !(await loadNewVersion()))) {
      return null
    }
    return { current: page.current, latest }
  } catch {
    return null
  }
}

/**
 * Watches for a newer build of the app on the server. The page knows its own
 * build id from the `<meta name="moost-build">` that `vite build` puts into the
 * client HTML; when the page becomes visible again, is restored from the
 * back/forward cache or the device comes back online (at most once per
 * `interval`), it fetches the server's id and calls `onNewBuild` when the two
 * differ. Failed checks are ignored; a network error is retried once after a
 * few seconds. With the option `pwa` the new version is loaded onto the device
 * first, so that `reload()` shows it at once, and an app that opened from the
 * device checks at the start too.
 *
 * Does nothing without a build id: in dev (`vite serve`), on the server, or on
 * a page not built by `@moostjs/vite`. Never throws. Returns a function that
 * stops watching.
 */
export function watchBuild(options: TWatchBuildOptions): () => void {
  const page = pageBuild()
  if (!page) {
    return noop
  }
  const { current, url } = page
  const interval = options.interval ?? 60_000
  // With the option `pwa` the page came from the device, and may be one version behind. Else it
  // was just loaded, so it is current: the first check waits one interval.
  const isFromDevice = hasPwaScript() && Boolean(navigator.serviceWorker?.controller)
  let lastCheck = isFromDevice ? 0 : Date.now()
  let checking = false
  let stopped = false
  let notified = current
  let retryTimer: ReturnType<typeof setTimeout> | undefined

  const check = async (retry = false) => {
    const elapsed = Date.now() - lastCheck
    // a negative elapsed time (the clock was set back) counts as due
    if (checking || document.visibilityState === 'hidden' || (elapsed >= 0 && elapsed < interval)) {
      return
    }
    checking = true
    let latest: string | undefined
    try {
      const res = await requestBuildFile(url)
      lastCheck = Date.now()
      latest = await readBuildId(res)
      if (latest && latest !== current && latest !== notified && !(await loadNewVersion())) {
        return
      }
    } catch {
      // A network error does not count as a check: retry once shortly (a resumed
      // device often has no network for the first seconds), then on the next trigger.
      if (!retry && !stopped) {
        retryTimer = setTimeout(() => void check(true), RETRY_MS)
      }
      return
    } finally {
      checking = false
    }
    if (stopped || !latest) {
      return
    }
    if (latest === current) {
      notified = current // back on this build (a rollback): report the next new one again
    } else if (latest !== notified) {
      notified = latest
      try {
        options.onNewBuild(reloadPage, { current, latest })
      } catch (error) {
        // the app's bug, reported like an uncaught error, without breaking the watcher
        if (typeof reportError === 'function') {
          reportError(error)
        }
      }
    }
  }
  const onTrigger = () => void check()
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) {
      void check() // restored from the back/forward cache
    }
  }
  let recovering = false
  const onPreloadError = async () => {
    if (recovering) {
      return // a lazy route with CSS fails twice
    }
    recovering = true
    try {
      const { ok } = await requestBuildFile(url)
      if (ok && !stopped) {
        await Promise.all([refetchLinkedFiles(), loadNewVersion()])
        if (!stopped) {
          reloadPage()
        }
      }
    } catch {
      // the server is away: a reload would replace the page with the browser's error page
    } finally {
      recovering = false
    }
  }

  document.addEventListener('visibilitychange', onTrigger)
  window.addEventListener('online', onTrigger)
  window.addEventListener('pageshow', onPageShow)
  if (options.reloadOnPreloadError !== false) {
    window.addEventListener('vite:preloadError', onPreloadError)
  }
  if (isFromDevice) {
    void check()
  }
  return () => {
    stopped = true
    clearTimeout(retryTimer)
    document.removeEventListener('visibilitychange', onTrigger)
    window.removeEventListener('online', onTrigger)
    window.removeEventListener('pageshow', onPageShow)
    window.removeEventListener('vite:preloadError', onPreloadError)
  }
}

/** The event of Chrome and Edge, kept by the script that the option `pwa` adds to the page. */
interface TInstallEvent {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>
}
type TInstallWindow = Window & { __moostInstall?: TInstallEvent; __moostStart?: boolean }

/**
 * Loads the app onto this device, for the option `pwa` with `start: 'manual'`: call it once the
 * visitor has become a user, after the sign-in for example. More calls, and calls on a device that
 * has the app already, do nothing.
 */
export function startPwa(): void {
  if (typeof window !== 'undefined') {
    ;(window as TInstallWindow).__moostStart = true // the script of the page may come later
    window.dispatchEvent(new Event('moost:start'))
  }
}

/**
 * For an "Install" button of your own (with the option `pwa`). Calls `callback` once the browser
 * can install the app, with a function to call on the press of the button: it opens the question
 * of the browser and resolves whether the user has said yes. It works once; hide the button then.
 *
 * Only Chrome, Edge and other browsers of their family offer this. In Safari and Firefox, and
 * when the app is installed already, `callback` is not called: there the menu of the browser
 * installs the app. Returns a function that stops waiting.
 */
export function onInstallable(callback: (install: () => Promise<boolean>) => void): () => void {
  if (typeof window === 'undefined') {
    return noop
  }
  const page = window as TInstallWindow
  const offer = () => {
    callback(async () => {
      const event = page.__moostInstall
      if (!event) {
        return false
      }
      delete page.__moostInstall
      const { outcome } = await event.prompt()
      return outcome === 'accepted'
    })
  }
  if (page.__moostInstall) {
    offer()
  }
  window.addEventListener('moost:installable', offer)
  return () => window.removeEventListener('moost:installable', offer)
}
