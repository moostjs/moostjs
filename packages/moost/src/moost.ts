// oxlint-disable max-params
import type { TProvideRegistry, TReplaceRegistry } from '@prostojs/infact'
import { createProvideRegistry, getClassKey, Infact } from '@prostojs/infact'
import type { TConsoleBase } from '@prostojs/logger'
import { ProstoLogger } from '@prostojs/logger'
import { getConstructor, isConstructor, Mate } from '@prostojs/mate'
import { createEventContext, defineEventKind, getContextInjector } from '@wooksjs/event-core'
import { Hookable } from 'hookable'

import { adapterProvideToken, getAdapterBrand } from './adapter-brand'
import { announceHandler } from './announce'
import { bindControllerMethods } from './binding/bind-controller'
import type { TFnInitHook, TInitHook } from './binding/bind-types'
import type { TInheritanceAuditMode } from './binding/inheritance-audit'
import { auditLostCtorParams, auditRouteDrop } from './binding/inheritance-audit'
import type { TParamAuditFinding, TParamAuditMode } from './binding/param-audit'
import { auditParams, formatParamAuditError, resolveParamAuditMode } from './binding/param-audit'
import type { TAny, TAnyFn, TClassConstructor, TEmpty, TFunction, TObject } from './common-types'
import { setControllerContext } from './composables'
import type { TInterceptorDef } from './decorators'
import { TInterceptorPriority } from './decorators'
import type { TDisposeError, TDisposeHook } from './dispose'
import { describeDisposeErrors, disposeWithHooks, errorMessage, runHook } from './dispose'
import { registerDisposeOnSignals } from './dispose-signals'
import { getEventScope, holdEventScopeLazily } from './event-scope'
import type { InterceptorHandler } from './interceptor-handler'
import { getDefaultLogger, setDefaultLogger } from './logger'
import type { TInterceptorData, TMoostHandler, TMoostMetadata } from './metadata'
import { getMoostMate } from './metadata'
import { registerDiagnosticsSource } from './metadata/diagnostics'
import { getInfactSingletonInstances, getMoostInfact } from './metadata/infact'
import { sharedPipes } from './pipes/shared-pipes'
import type { TPipeData, TPipeFn } from './pipes/types'
import { TPipePriority } from './pipes/types'
import { joinPrefix, mergeSorted } from './shared-utils'
import type { TContextInjectorHook, TControllerOverview, THandlerOverview } from './types'
import { getIterceptorHandlerFactory } from './utils'

/**
 * Event kind of a run started with {@link Moost.runDetached} (`eventTypeKey` = `'DETACHED'`).
 * Its own event, with no request: HTTP composables are not available inside.
 */
export const detachedKind = defineEventKind('DETACHED', {})

/** Options for {@link Moost.runDetached}. */
export interface TRunDetachedOptions {
  /** Logger of the run (`useLogger()` inside, and where a failure is logged). Default: `app.getLogger(name)`. */
  logger?: TConsoleBase
}

export type { TConsoleBase } from '@prostojs/logger'
export { ProstoLogger } from '@prostojs/logger'
export { clearGlobalWooks, getGlobalWooks } from 'wooks'

export interface TMoostOptions {
  /**
   * Global path prefix — mounts the whole app under one path segment.
   *
   * This is the first-class "serve everything under `/api`" option: every
   * controller (registered via `registerControllers`, imported through
   * `@ImportController`, or the Moost subclass itself) computes its mount
   * path as `globalPrefix + '/' + <own prefix>`, so
   * `new Moost({ globalPrefix: 'api' })` mounts a `@Controller('users')`
   * class at `/api/users` without touching any registration call.
   *
   * All registration forms stay under `globalPrefix` — even the
   * prefix-replacing ones (`[prefix, Ctrl]` tuple, `mode: 'replace'`) only
   * replace the controller's own `@Controller` prefix, never the global one.
   * Extra/duplicate slashes are normalized by the router.
   */
  globalPrefix?: string
  logger?: TConsoleBase
  /**
   * Bind-time DI diagnostics, evaluated during `init()`.
   *
   * `paramTypes` audits constructor and handler params whose emitted design
   * type is unusable for DI — `Object` (class imported with `import type`, or
   * an interface/union type) or `undefined` (circular import) — and that carry
   * no explicit resolution (`@Inject`, `@Resolve`-based decorators, `@Circular`):
   * - `'error'` — log every finding and reject `init()` when a non-optional
   *   constructor param is affected (it would fail at instantiation anyway);
   * - `'warn'` — log findings, never throw;
   * - `'off'` — skip the audit entirely.
   *
   * Defaults to `'error'` when `NODE_ENV !== 'production'`, `'warn'` otherwise.
   * Optional/nullable constructor params and handler method params are always
   * warn-only (`undefined` injection is legal there).
   */
  diagnostics?: {
    paramTypes?: TParamAuditMode
    /**
     * `inheritance` audits every registered controller for the two subclassing
     * traps (warn-only, never rejects `init()`):
     * - a class that does not bind some of its ancestors' route handlers —
     *   also when it re-declares the others — without a deliberate
     *   `@Inherit(false)` (on the class, or on an overriding method) — those
     *   routes silently 404 (fires both when no `@Inherit` decision exists and
     *   when `@Inherit()` is present but an undecorated intermediate class
     *   breaks the chain; the warning names the routes and the broken link);
     * - a DI-instantiated class with no effective constructor param metadata
     *   while a decorated ancestor declares constructor params — dependencies
     *   silently resolve to `undefined` (or the class is not seen as
     *   injectable at all when it carries no metadata).
     *
     * `'warn'` (default) logs a warning naming both classes and the fix
     * (`@Inherit()` or re-declaring); `'off'` skips the audit.
     */
    inheritance?: TInheritanceAuditMode
  }
}

/**
 * Object registration form for {@link Moost.registerControllers}: mounts a
 * group of controllers under a shared path prefix with explicit composition
 * semantics (see `mode`).
 */
export interface TControllersGroup {
  /**
   * Path segment applied to every controller of the group
   * (always mounted under `globalPrefix` when one is set).
   */
  prefix: string
  /** Controllers (classes or instances) to register. */
  controllers: (TObject | TFunction)[]
  /**
   * How `prefix` combines with each controller's own `@Controller(...)` prefix:
   * - `'prepend'` (default) — `globalPrefix + '/' + prefix + '/' + own prefix`;
   * - `'replace'` — `prefix` replaces the controller's own prefix
   *   (same semantics as the `[prefix, controller]` tuple form).
   */
  mode?: 'prepend' | 'replace'
}

/**
 * Normalized internal shape of a pending controller registration —
 * `registerControllers` reduces all of its accepted forms to this.
 */
export interface TControllerRegistration {
  controller: TObject | TFunction
  /**
   * Replaces the controller's own `@Controller` prefix
   * (tuple form / object form with `mode: 'replace'`).
   */
  replaceOwnPrefix?: string
  /**
   * Inserted between `globalPrefix` and the controller's own prefix
   * (object form with `mode: 'prepend'`).
   */
  prependPrefix?: string
}

/**
 * Detects the object registration form of `registerControllers`: a plain
 * object (no class prototype) carrying a `controllers` array. Controller
 * instances are class instances and never match, so all pre-existing
 * registration forms bind unchanged.
 */
function isControllersGroup(
  entry: TObject | TFunction | [string, TObject | TFunction] | TControllersGroup,
): entry is TControllersGroup {
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
    return false
  }
  const proto: unknown = Object.getPrototypeOf(entry)
  return (
    (proto === Object.prototype || proto === null) &&
    Array.isArray((entry as TControllersGroup).controllers)
  )
}

/** Options of `setProvideRegistry` / `setReplaceRegistry`. */
export interface TRegistryMergeOptions {
  /**
   * `true` (default): entries replace existing ones for the same token.
   * `false`: register a lowest-precedence default, used only when neither the app subclass's
   * class-level decorator nor a normal `set*Registry()` entry exists for the token — regardless
   * of call order.
   */
  override?: boolean
}

/**
 * ## Moost
 * Main moostjs class that serves as a shell for Moost Adapters
 *
 * ### Usage with HTTP Adapter
 * ```ts
 * │  // HTTP server example
 * │  import { MoostHttp, Get } from '@moostjs/event-http'
 * │  import { Moost, Param } from 'moost'
 * │
 * │  class MyServer extends Moost {
 * │      @Get('test/:name')
 * │      test(@Param('name') name: string) {
 * │          return { message: `Hello ${name}!` }
 * │      }
 * │  }
 * │
 * │  const app = new MyServer()
 * │  const http = new MoostHttp()
 * │  app.adapter(http).listen(3000, () => {
 * │      app.getLogger('MyApp').log('Up on port 3000')
 * │  })
 * │  app.init()
 * ```
 * ### Usage with CLI Adapter
 * ```ts
 * │  // CLI example
 * │  import { MoostCli, Cli, CliOption, cliHelpInterceptor } from '@moostjs/event-cli'
 * │  import { Moost, Param } from 'moost'
 * │
 * │  class MyApp extends Moost {
 * │      @Cli('command/:arg')
 * │      command(
 * │         @Param('arg')
 * │         arg: string,
 * │         @CliOption('test', 't')
 * │         test: boolean,
 * │      ) {
 * │          return `command run with flag arg=${ arg }, test=${ test }`
 * │      }
 * │  }
 * │
 * │  const app = new MyApp()
 * │  app.applyGlobalInterceptors(cliHelpInterceptor())
 * │
 * │  const cli = new MoostCli()
 * │  app.adapter(cli)
 * │  app.init()
 * ```
 */
export class Moost extends Hookable {
  protected logger: TConsoleBase

  protected pipes: TPipeData[] = Array.from(sharedPipes)

  protected interceptors: TInterceptorData[] = []

  protected adapters: TMoostAdapter<TAny>[] = []

  protected controllersOverview: TControllerOverview[] = []

  protected handlerOverviewIndex?: Map<TFunction, Map<string, THandlerOverview[]>>

  protected initHooks: TInitHook[] = []

  protected initHookPhase: 'pending' | 'running' | 'done' = 'pending'

  protected provide: TProvideRegistry = createProvideRegistry(
    [Infact, getMoostInfact],
    [Mate, getMoostMate],
  )

  protected replace: TReplaceRegistry = {}

  /** Lowest-precedence layers, filled by `set*Registry(reg, { override: false })`. */
  protected defaultProvide: TProvideRegistry = {}

  protected defaultReplace: TReplaceRegistry = {}

  protected unregisteredControllers: TControllerRegistration[] = []

  /** Param-audit findings collected while binding controllers, flushed by `init()`. */
  protected paramAuditFindings: TParamAuditFinding[] = []

  /** Effective `diagnostics.paramTypes` mode, resolved once (see {@link TMoostOptions}). */
  protected readonly paramAuditMode: TParamAuditMode

  /** Effective `diagnostics.inheritance` mode (see {@link TMoostOptions}). */
  protected readonly inheritanceAuditMode: TInheritanceAuditMode

  /** Set once `init()` completes — late provide/replace registrations then warn. */
  protected initialized = false

  /**
   * SINGLETON controller instances this app obtained at bind time (DI-resolved
   * or registered as objects). They are disposed together with the DI registry
   * singletons — an object-registered controller never enters the Infact
   * registry, so it would otherwise be missed.
   */
  protected singletonInstances = new Set<TObject>()

  /** In-flight/settled `dispose()` run — makes disposal idempotent. */
  protected disposePromise?: Promise<void>

  /** Functions registered with {@link addDisposeHook}. */
  protected disposeHooks: TDisposeHook[] = []

  /** Detached runs in flight — {@link dispose} waits for them before the instance hooks. */
  protected detachedRuns = new Set<Promise<unknown>>()

  /** Set when {@link dispose} reaches its hooks — {@link runDetached} starts nothing from then on. */
  protected detachedRunsClosed = false

  constructor(protected options?: TMoostOptions) {
    super()
    this.paramAuditMode = resolveParamAuditMode(options?.diagnostics?.paramTypes)
    this.inheritanceAuditMode = options?.diagnostics?.inheritance || 'warn'
    this.logger = options?.logger || getDefaultLogger(`${__DYE_DIM__ + __DYE_MAGENTA__}moost`)
    setDefaultLogger(this.logger)
    const mate = getMoostMate()
    Object.assign(mate, { logger: this.getLogger('mate') })
  }

  _fireEventStart(source: TMoostAdapter<unknown>) {
    this.callHook('event-start', source)
  }

  _fireEventEnd(source: TMoostAdapter<unknown>) {
    this.callHook('event-end', source)
  }

  /**
   * ### getLogger
   * Provides application logger
   * ```js
   * // get logger with topic = "App"
   * const logger = app.getLogger('App')
   * logger.log('...')
   * ```
   * @param topic
   * @returns
   */
  public getLogger(topic?: string) {
    if (topic && this.logger instanceof ProstoLogger) {
      return this.logger.createTopic(topic)
    }
    return this.logger
  }

  public adapter<T extends TMoostAdapter<TAny>>(a: T) {
    this.adapters.push(a)
    return a
  }

  public getControllersOverview() {
    return this.controllersOverview
  }

  /**
   * @internal Memoized index of the controllers overview (controller class →
   * method name → handler records), built once and reused for fast handler
   * lookups (see `getHandlerPaths`). Rebuilt whenever controllers are (re)bound.
   */
  public getHandlerOverviewIndex(): Map<TFunction, Map<string, THandlerOverview[]>> {
    if (!this.handlerOverviewIndex) {
      const index = new Map<TFunction, Map<string, THandlerOverview[]>>()
      for (const c of this.controllersOverview) {
        let byMethod = index.get(c.type)
        if (!byMethod) {
          byMethod = new Map<string, THandlerOverview[]>()
          index.set(c.type, byMethod)
        }
        for (const h of c.handlers) {
          const list = byMethod.get(h.method)
          if (list) {
            list.push(h)
          } else {
            byMethod.set(h.method, [h])
          }
        }
      }
      this.handlerOverviewIndex = index
    }
    return this.handlerOverviewIndex
  }

  /**
   * ### init
   * Ititializes adapter. Must be called after adapters are attached.
   */
  public async init() {
    this.setProvideRegistry(
      createProvideRegistry(
        [Moost, () => this],
        [ProstoLogger, () => this.logger],
        ['MOOST_LOGGER', () => this.logger],
      ),
    )
    for (const a of this.adapters) {
      const constructor = getConstructor(a)
      if (constructor) {
        this.setProvideRegistry(createProvideRegistry([constructor as TClassConstructor, () => a]))
        const brand = getAdapterBrand(constructor)
        if (brand !== undefined) {
          this.setProvideRegistry(createProvideRegistry([adapterProvideToken(brand), () => a]))
        }
      }
      if (typeof a.getProvideRegistry === 'function') {
        this.setProvideRegistry(a.getProvideRegistry())
      }
    }
    this.initHookPhase = 'pending'
    this.unregisteredControllers.unshift({ controller: this })
    let auditError: string | undefined
    try {
      await this.bindControllers()
    } finally {
      // expose this app's controllers overview to the DI diagnostics scans
      registerDiagnosticsSource(this)
      // param-audit findings are logged even when binding threw; a bind error then
      // propagates from the try block, taking precedence over the audit error
      auditError = this.flushParamAudit()
    }
    if (auditError) {
      throw new Error(auditError)
    }
    await this.runInitHooks()
    for (const a of this.adapters) {
      await a.onInit?.(this)
    }
    for (const a of this.adapters) {
      await a.onReady?.(this)
    }
    // Flagged only after the adapters' loops: registry updates made by
    // init() itself (top of this method) or by adapters during boot are part
    // of the normal init flow and must not trigger the late-registration
    // warning below (setProvideRegistry/setReplaceRegistry).
    this.initialized = true
  }

  /**
   * Runs every init hook exactly once, after all controllers are bound
   * (complete `getControllersOverview()`) and before the `adapter.onInit`
   * loop: `@MoostInit` controller methods and functions registered with
   * {@link addInitHook}. Hooks run in ascending `priority`, then registration
   * order. Each runs inside a synthetic init context (no interceptors; params
   * of `@MoostInit` methods resolve via the RESOLVE pipe only). Hooks added
   * while the pass runs are picked up. A throwing hook rejects `init()`
   * (fail-fast).
   */
  protected async runInitHooks() {
    this.initHookPhase = 'running'
    const done = new Set<TInitHook>()
    try {
      for (;;) {
        let next: TInitHook | undefined
        for (const hook of this.initHooks) {
          // strict `<`: the first-registered hook wins priority ties
          if (!done.has(hook) && (!next || hook.priority < next.priority)) {
            next = hook
          }
        }
        if (!next) {
          break
        }
        done.add(next)
        await this.runInitHook(next)
      }
    } finally {
      this.initHookPhase = 'done'
    }
  }

  protected async runInitHook(hook: TInitHook) {
    await createEventContext({ logger: this.logger }, async () => {
      if (hook.kind === 'fn') {
        setControllerContext(this, 'init' as keyof this, '', { prefix: '' })
        await (hook.fn as (app: this) => unknown)(this)
        return
      }
      const instance = await hook.getInstance()
      setControllerContext(instance, hook.method as keyof typeof instance, '', {
        prefix: hook.computedPrefix,
      })
      const args = hook.resolveArgs ? await hook.resolveArgs() : []
      await (instance as Record<string, TAnyFn>)[hook.method](...args)
    })
  }

  /**
   * ### addInitHook
   * Programmatic counterpart of `@MoostInit`: runs `fn` once during `init()`,
   * after every controller is bound (complete `getControllersOverview()`) and
   * before the adapters' `onInit`, in the same pass as `@MoostInit` hooks:
   * ascending `priority` (default 0), then registration order. Runs inside the
   * same synthetic init context (controller context = the app; no
   * interceptors, no request composables). A throwing hook rejects `init()`.
   *
   * May be called at any time:
   * - before the hook pass starts (including from a controller constructor
   *   during binding) — queued;
   * - while the pass runs (from another hook) — runs later in the same pass;
   * - after the pass finished — runs once, immediately (asynchronously, in its
   *   own init context) and is NOT stored, so it does not run again on
   *   re-init and per-request callers (`FOR_EVENT` constructors) do not grow
   *   the hook list. A failure is logged, since there is no `init()` left to
   *   reject.
   *
   * No de-duplication: registering the same function twice runs it twice
   * (per-request callers should guard non-idempotent work themselves). Hooks
   * registered before or during a pass re-run on re-init exactly like
   * `@MoostInit` hooks; to get a hook on every future init, register it
   * before `init()`.
   */
  public addInitHook(fn: (app: this) => unknown, opts?: { priority?: number }): void {
    const hook: TInitHook = {
      kind: 'fn',
      priority: opts?.priority ?? 0,
      fn: fn as TFnInitHook['fn'],
    }
    if (this.initHookPhase === 'done') {
      // late: run once, never stored (FOR_EVENT callers would grow the list per request)
      this.runInitHook(hook).catch((error: unknown) => {
        this.logger.error(`Late init hook failed: ${errorMessage(error)}`)
      })
      return
    }
    this.initHooks.push(hook)
  }

  /**
   * ### addDisposeHook
   * Programmatic counterpart of `@MoostDispose`: runs `fn(app)` once on
   * {@link dispose} — after every adapter's `onDispose` (no new work comes in), in the
   * same pass as the `@MoostDispose` instance hooks, by ascending `priority`
   * (default 0; instance hooks first on ties). Awaited; a failure is collected into
   * the `AggregateError` `dispose()` rejects with, after the other hooks ran.
   *
   * Use it for resources the app itself owns — a timer, a periodic sweep, a queue
   * consumer started in an init hook.
   *
   * With `phase: 'drain'` it runs while the adapters stop, together with their `onDispose` and
   * before every other hook (`priority` does not apply): for work that would keep an adapter
   * waiting, such as ending event streams and long polls.
   *
   * Hooks registered after `dispose()` was called do not run.
   *
   * ```ts
   * app.addInitHook(() => {
   *   const timer = setInterval(() => void app.runDetached('sweep', sweepExpired), 60_000)
   *   app.addDisposeHook(() => clearInterval(timer))
   * })
   * app.addDisposeHook(() => liveStreams.closeAll(), { phase: 'drain' })
   * ```
   */
  public addDisposeHook(
    fn: (app: this) => unknown,
    opts?: { priority?: number; phase?: 'drain' },
  ): void {
    this.disposeHooks.push({
      instance: this,
      method: `addDisposeHook(${fn.name || 'anonymous'})`,
      priority: opts?.priority ?? 0,
      drain: opts?.phase === 'drain',
      fn: () => fn(this),
    })
  }

  /**
   * ### runDetached
   * Runs `fn` as its own event, detached from the caller: a fresh ROOT event context
   * (kind {@link detachedKind}, not a child of the calling request, so nothing it does is tied
   * to the request's lifetime), with its own `FOR_EVENT` DI scope — released when `fn`
   * settles — and the app as controller context (`useControllerContext().instantiate()` works).
   * Context-injector instrumentation (OpenTelemetry) sees it as a `DETACHED` event.
   *
   * Call it from a handler to do work after the response, without awaiting it. The returned
   * promise resolves with `fn`'s result, or `undefined` when it fails — a failure is logged
   * (`opts.logger`, default the app logger topic `name`) and never rejects, so a forgotten
   * `await` cannot crash the process. It is not a job queue: nothing persists or retries it.
   *
   * {@link dispose} waits for every run before its hooks close resources. Once the dispose
   * hooks start (and after disposal), it starts nothing: `fn` is not called, a warning naming
   * the run is logged through the run's logger, and the promise resolves `undefined`.
   *
   * ```ts
   * @Post('signup')
   * signup(@Body() user: TUser) {
   *   void this.app.runDetached('welcome-mail', () => this.mailer.sendWelcome(user.email))
   *   return { ok: true }
   * }
   * ```
   */
  public runDetached<R>(
    name: string,
    fn: () => R | Promise<R>,
    opts?: TRunDetachedOptions,
  ): Promise<Awaited<R> | undefined> {
    const logger = opts?.logger ?? this.getLogger(name)
    if (this.detachedRunsClosed) {
      logger.warn(`Detached run "${name}" not started: the app is being disposed`)
      return Promise.resolve(undefined)
    }
    // annotated: inferred from `await fn()`, the promise would be typed `R`, not `Awaited<R>`
    const run = createEventContext(
      { logger },
      detachedKind,
      {},
      async (): Promise<Awaited<R> | undefined> => {
        const release = holdEventScopeLazily(getEventScope())
        setControllerContext(this, 'runDetached' as keyof this, '', { prefix: '' })
        // instrumentation names the event after the run (OpenTelemetry: span `DETACHED <name>`)
        announceHandler(getContextInjector<TContextInjectorHook>(), detachedKind.name, name)
        try {
          return await fn()
        } catch (error) {
          logger.error(`Detached run "${name}" failed: ${errorMessage(error)}`, error)
          return undefined
        } finally {
          release()
        }
      },
    )
    this.detachedRuns.add(run)
    void run.finally(() => this.detachedRuns.delete(run))
    return run
  }

  /**
   * ### dispose
   * Graceful shutdown: stops the adapters, then runs every `@MoostDispose`
   * hook of every singleton this app can reach — DI registry singletons
   * (`@Injectable()` providers included) plus the controller instances bound at
   * boot. A class with no decorated hook but an `[Symbol.asyncDispose]()` /
   * `[Symbol.dispose]()` method is disposed through that.
   *
   * Order: every adapter's `onDispose` (stop taking new work first), started in
   * registration order and awaited together with the `phase: 'drain'` hooks, then it waits until no {@link runDetached} run is left (runs
   * started meanwhile included, so overlapping timer runs keep it waiting), then
   * instance hooks and {@link addDisposeHook} functions by ascending `priority`.
   * Everything is awaited, failures never stop the run — once all hooks have
   * run, a failed disposal rejects the returned promise with an `AggregateError`
   * naming each failing `Class.method`.
   *
   * Idempotent: the promise of the first call is returned for every later one,
   * and an instance already disposed (e.g. ejected by the `@moostjs/vite` dev
   * server) is skipped.
   *
   * DI registries and metadata caches are left intact — use the existing
   * cleanup helpers when a clean container is what you need.
   *
   * ```ts
   * app.disposeOnSignals() // SIGTERM + SIGINT → dispose() → re-raise
   * ```
   */
  public dispose(): Promise<void> {
    if (!this.disposePromise) {
      this.disposePromise = this.runDispose()
    }
    return this.disposePromise
  }

  /**
   * ### disposeOnSignals
   * Disposes this app when the process receives one of `signals` (default
   * `['SIGTERM', 'SIGINT']`), then re-raises the signal with no listener left,
   * so the process exits with Node's default status for it (as process 1 of a
   * container, where that signal has no effect, it exits with `128 + n`).
   *
   * Registers each process listener **once per process**: calling it again —
   * e.g. the entry re-executing under the `@moostjs/vite` dev server — re-targets
   * the existing listeners at the newest app instead of stacking one handler per
   * old app (which is what a plain `process.once(...)` in the entry does, until
   * Node warns about a listener leak). Signals are unioned across calls; an
   * already-registered one is never replaced or removed.
   *
   * A second signal while disposal runs gets Node's default handling, since the
   * listeners are already removed. A failing `dispose()` is logged as a warning
   * and the signal is re-raised all the same.
   *
   * Returns a function that unregisters the listeners (tests, embedded runners).
   *
   * ```ts
   * await app.init()
   * app.disposeOnSignals()
   * ```
   */
  public disposeOnSignals(signals: NodeJS.Signals[] = ['SIGTERM', 'SIGINT']): () => void {
    return registerDisposeOnSignals(this, signals)
  }

  /**
   * Starts every adapter's `onDispose` in registration order, then awaits them all: one adapter
   * may only finish once another has started. Errors are collected, not fatal.
   */
  protected async disposeAdapters(): Promise<TDisposeError[]> {
    const errors: TDisposeError[] = []
    await Promise.all(
      this.adapters.map(async (a) => {
        try {
          await a.onDispose?.(this)
        } catch (error) {
          errors.push({ instance: a, method: 'onDispose', error })
          this.logger.warn(`[moost] adapter "${a.name}" onDispose failed: ${errorMessage(error)}`)
        }
      }),
    )
    return errors
  }

  /** The one-shot body behind {@link Moost.dispose} (see its docs for the contract). */
  protected async runDispose(): Promise<void> {
    // hooks registered from here on (e.g. during the awaits below) do not run
    const fnHooks = this.disposeHooks.filter((h) => !h.drain)
    const drainHooks = this.disposeHooks.filter((h) => h.drain)
    const drainErrors: TDisposeError[] = []
    // the adapters start first: they take no new work by the time a drain hook runs
    const [errors] = await Promise.all([
      this.disposeAdapters(),
      ...drainHooks.map((h) => runHook(h, drainErrors, { logger: this.logger })),
    ])
    errors.push(...drainErrors)
    // intake stopped: let the detached runs finish against still-open resources, including
    // runs started while waiting
    while (this.detachedRuns.size > 0) {
      await Promise.allSettled(this.detachedRuns)
    }
    // no await after the empty check, so no run slips in before the hooks
    this.detachedRunsClosed = true
    const candidates = [...getInfactSingletonInstances(), ...this.singletonInstances]
    const result = await disposeWithHooks(candidates, fnHooks, {
      logger: this.logger,
      onError: 'warn',
    })
    errors.push(...result.errors)
    this.logger.debug(
      `[moost] disposed: ${this.adapters.length} adapter(s), ${result.hooks + drainHooks.length} hook(s), ${errors.length} error(s)`,
    )
    if (errors.length > 0) {
      throw new AggregateError(
        errors.map((e) => e.error),
        describeDisposeErrors(errors),
      )
    }
  }

  /**
   * Param audit of a DI-instantiated controller class' constructor params.
   * Findings are collected for `init()` to flush. Returns `true` when the
   * bind-time SINGLETON instantiation must be skipped: in `'error'` mode a
   * fatal-capable finding guarantees `init()` rejects with the aggregated
   * audit error (naming class and param), which the generic infact
   * instantiation error would otherwise preempt.
   */
  protected collectConstructorAudit(className: string, classMeta?: TMoostMetadata): boolean {
    if (this.paramAuditMode === 'off' || !classMeta?.injectable) {
      return false
    }
    const findings = auditParams(classMeta.params, { className })
    this.paramAuditFindings.push(...findings)
    return this.paramAuditMode === 'error' && findings.some((f) => f.severity === 'fatal-capable')
  }

  /**
   * Flushes the param-audit findings collected during binding: every finding is logged as a
   * warning; in `'error'` mode, fatal-capable findings are folded into one
   * aggregate error message listing all of them, returned for `init()` to
   * throw (`init()` owns the precedence between this and a bind error).
   */
  protected flushParamAudit(): string | undefined {
    const findings = this.paramAuditFindings
    this.paramAuditFindings = []
    for (const f of findings) {
      this.logger.warn(f.message)
    }
    const fatal = findings.filter((f) => f.severity === 'fatal-capable')
    if (fatal.length > 0 && this.paramAuditMode === 'error') {
      return formatParamAuditError(fatal)
    }
    return undefined
  }

  protected async bindControllers() {
    const provide = this.appProvideRegistry()
    const replace = this.appReplaceRegistry()
    const globalPrefix = this.options?.globalPrefix || ''
    for (const { controller, prependPrefix, replaceOwnPrefix } of this.unregisteredControllers) {
      await this.bindController(
        controller,
        provide,
        replace,
        prependPrefix ? joinPrefix(globalPrefix, prependPrefix) : globalPrefix,
        replaceOwnPrefix,
      )
    }
    this.unregisteredControllers = []
  }

  protected async bindController(
    controller: TFunction | TObject,
    provide: TProvideRegistry,
    replace: TReplaceRegistry,
    globalPrefix: string,
    replaceOwnPrefix?: string,
  ) {
    const mate = getMoostMate()
    const classMeta = mate.read(controller)
    const infact = getMoostInfact()
    const isControllerConsructor = isConstructor(controller)

    const ownPrefix =
      typeof replaceOwnPrefix === 'string' ? replaceOwnPrefix : classMeta?.controller?.prefix || ''
    const computedPrefix = joinPrefix(globalPrefix, ownPrefix)

    const pipes = mergeSorted(this.pipes, classMeta?.pipes)
    let instance: TObject | undefined
    const customData = { pipes, provide, replace }
    const infactOpts = { provide, replace, customData }
    const skipInstantiation =
      isControllerConsructor &&
      this.collectConstructorAudit((controller as TFunction).name, classMeta)
    const classConstructor = isConstructor(controller)
      ? controller
      : (getConstructor(controller) as TClassConstructor)
    const auditInput = { classConstructor, classMeta, diInstantiated: isControllerConsructor }
    // collected before the class is instantiated: an inherited constructor called without its
    // dependencies usually throws there, and init() logs the findings also when binding threw
    const lostCtorParams =
      this.inheritanceAuditMode === 'off' ? undefined : auditLostCtorParams(auditInput)
    if (lostCtorParams) {
      this.paramAuditFindings.push(lostCtorParams)
    }
    if (
      !skipInstantiation &&
      isControllerConsructor &&
      (classMeta?.injectable === 'SINGLETON' || classMeta?.injectable === true)
    ) {
      await createEventContext({ logger: this.logger }, async () => {
        setControllerContext(this, 'bindController' as keyof this, '', { prefix: computedPrefix })
        instance = (await infact.get(
          controller as TClassConstructor<TAny>,
          infactOpts,
        )) as Promise<TObject>
      })
    } else if (!isControllerConsructor) {
      instance = controller
      infact.setInstanceRegistries(instance, provide, replace, customData)
    }
    if (instance) {
      // Remember the singleton so `dispose()` reaches it even when it never
      // lands in the Infact registry (object-registered controllers, `this`).
      this.singletonInstances.add(instance)
    }

    // getInstance - instance factory for resolving SINGLETON and FOR_EVENT instance
    const getInstance = instance
      ? () => instance!
      : (): Promise<TObject> =>
          infact.get(controller as TClassConstructor<TAny>, infactOpts) as Promise<TObject>

    const controllerOverview = await bindControllerMethods({
      getInstance,
      classConstructor,
      adapters: this.adapters,
      globalPrefix,
      replaceOwnPrefix,
      interceptors: Array.from(this.interceptors),
      pipes,
      provide: classMeta?.provide,
      replace: classMeta?.replace,
      logger: this.logger,
      moostInstance: this,
      registerInitHook: (hook) => this.initHooks.push(hook),
      reportParamAudit:
        this.paramAuditMode === 'off'
          ? undefined
          : (findings) => this.paramAuditFindings.push(...findings),
    })
    this.controllersOverview.push(controllerOverview)
    // inheritance audit (warn-only) — the route-drop trap, known once the handlers are bound
    const routeDrop =
      this.inheritanceAuditMode === 'off'
        ? undefined
        : auditRouteDrop({
            ...auditInput,
            boundMethods: new Set(controllerOverview.handlers.map((h) => String(h.method))),
          })
    if (routeDrop) {
      this.paramAuditFindings.push(routeDrop)
    }
    this.handlerOverviewIndex = undefined // overview changed — drop the memoized index
    if (classMeta?.importController) {
      const prefix =
        typeof replaceOwnPrefix === 'string' ? replaceOwnPrefix : classMeta.controller?.prefix
      const mergedProvide = { ...provide, ...classMeta.provide }
      const mergedReplace = { ...this.appReplaceRegistry(), ...classMeta.replace }
      for (const ic of classMeta.importController) {
        if (ic.typeResolver) {
          const isConstr = isConstructor(ic.typeResolver)
          const isFunc = typeof ic.typeResolver === 'function'
          await this.bindController(
            isConstr
              ? ic.typeResolver
              : isFunc
                ? await (ic.typeResolver as TFunction)()
                : ic.typeResolver,
            ic.provide ? { ...mergedProvide, ...ic.provide } : mergedProvide,
            mergedReplace,
            joinPrefix(globalPrefix, prefix || ''),
            ic.prefix,
          )
        }
      }
    }
  }

  applyGlobalPipes(...items: (TPipeFn | TPipeData)[]) {
    for (const item of items) {
      if (typeof item === 'function') {
        this.pipes.push({
          handler: item,
          priority: typeof item.priority === 'number' ? item.priority : TPipePriority.TRANSFORM,
        })
      } else {
        this.pipes.push({
          handler: item.handler,
          priority: item.priority,
        })
      }
    }
    this.globalInterceptorHandler = undefined
    return this
  }

  protected globalInterceptorHandler?: () => InterceptorHandler | undefined

  /**
   * Provides InterceptorHandler with global interceptors and pipes.
   * Used to process interceptors when event handler was not found.
   *
   * @returns IterceptorHandler
   */
  getGlobalInterceptorHandler() {
    if (!this.globalInterceptorHandler) {
      const mate = getMoostMate()
      const thisMeta = mate.read(this)
      const pipes = mergeSorted(this.pipes, thisMeta?.pipes)
      const interceptors = mergeSorted(this.interceptors, thisMeta?.interceptors)
      this.globalInterceptorHandler = getIterceptorHandlerFactory(
        interceptors,
        () => this as unknown as TObject,
        pipes,
      )
    }
    return this.globalInterceptorHandler()
  }

  applyGlobalInterceptors(...items: (TClassConstructor | TInterceptorDef | TInterceptorData)[]) {
    const mate = getMoostMate()
    for (const item of items) {
      if (typeof item === 'function') {
        // Class constructor with @Interceptor metadata
        const meta = mate.read(item)
        this.interceptors.push({
          handler: item,
          priority: meta?.interceptor?.priority ?? TInterceptorPriority.INTERCEPTOR,
          name: item.name || '<anonymous>',
        })
      } else if ('handler' in item) {
        // TInterceptorData (already wrapped)
        this.interceptors.push(item as TInterceptorData)
      } else {
        // TInterceptorDef (object with before/after/error)
        this.interceptors.push({
          handler: item,
          priority: item.priority ?? TInterceptorPriority.INTERCEPTOR,
          name: item._name || '<anonymous>',
        })
      }
    }
    this.globalInterceptorHandler = undefined
    return this
  }

  /**
   * Register new entries to provide as dependency injections
   *
   * Ordering rule: call this **before `init()`**. `init()` snapshots the
   * provide registry once when binding controllers, so entries added later are
   * never seen by already-bound controllers (sibling registration order does
   * not matter — only the before/after-`init()` boundary does). To scope
   * providers to part of the app, use class-level `@Provide` on a parent
   * controller — it flows parent → child through `@ImportController`, never
   * to siblings.
   * @param provide - Provide Registry (use createProvideRegistry from '\@prostojs/infact')
   * @param opts - `{ override: false }` registers a default: used only when neither `@Provide`
   *   on the app subclass nor a normal `setProvideRegistry` entry exists for the token,
   *   regardless of call order.
   * @returns
   */
  setProvideRegistry(provide: TProvideRegistry, opts?: TRegistryMergeOptions) {
    if (this.initialized) {
      this.logger.warn(
        '[moost] setProvideRegistry() called after init() — already-bound controllers will not ' +
          'see these providers. Register providers before init(), or provide them via @Provide ' +
          'on a parent controller.',
      )
    }
    if (opts?.override === false) {
      this.defaultProvide = { ...this.defaultProvide, ...provide }
    } else {
      this.provide = { ...this.provide, ...provide }
    }
    return this
  }

  /**
   * Register replace classes to provide as dependency injections
   *
   * Ordering rule: call this **before `init()`**. `init()` snapshots the
   * replace registry once when binding controllers, so replacements added
   * later are never seen by already-bound controllers.
   * @param replace - Replace Registry (use createReplaceRegistry from '\@prostojs/infact')
   * @param opts - `{ override: false }` registers a default: used only when neither `@Replace`
   *   on the app subclass nor a normal `setReplaceRegistry` entry exists for the class,
   *   regardless of call order.
   * @returns
   */
  setReplaceRegistry(replace: TReplaceRegistry, opts?: TRegistryMergeOptions) {
    if (this.initialized) {
      this.logger.warn(
        '[moost] setReplaceRegistry() called after init() — already-bound controllers will not ' +
          'see these replacements. Register replacements before init().',
      )
    }
    if (opts?.override === false) {
      this.defaultReplace = { ...this.defaultReplace, ...replace }
    } else {
      this.replace = { ...this.replace, ...replace }
    }
    return this
  }

  /**
   * Effective app-level replace registry, lowest to highest precedence: defaults
   * (`override: false`), `@Replace` on the app subclass, `setReplaceRegistry()` entries.
   * A controller's own `@Replace` is NOT app-level (it only reaches that controller's direct imports).
   */
  protected appReplaceRegistry(): TReplaceRegistry {
    return { ...this.defaultReplace, ...getMoostMate().read(this)?.replace, ...this.replace }
  }

  /** Effective app-level provide registry (same layering as `appReplaceRegistry`). */
  protected appProvideRegistry(): TProvideRegistry {
    return { ...this.defaultProvide, ...getMoostMate().read(this)?.provide, ...this.provide }
  }

  /**
   * The class `type` is replaced with app-wide (one hop, like the DI container), or `undefined`.
   * Works before and after `init()`; never warns. Per-controller `@Replace` is not reported.
   */
  getReplacement<T>(type: TClassConstructor<T>): TClassConstructor<T> | undefined {
    return this.appReplaceRegistry()[getClassKey(type)] as TClassConstructor<T> | undefined
  }

  /**
   * `getReplacement(type) !== undefined`.
   */
  hasReplacement(type: TClassConstructor): boolean {
    return this.getReplacement(type) !== undefined
  }

  /**
   * Frozen shallow copy of the effective app-level replace registry
   * (keys are `getClassKey(Class)` symbols). Mutating it never affects the app.
   */
  getReplaceRegistry(): Readonly<TReplaceRegistry> {
    return Object.freeze(this.appReplaceRegistry())
  }

  /**
   * Register controllers with the app (similar to the `@ImportController` decorator).
   *
   * Accepted forms (mixable in one call):
   *
   * 1. **Class or instance** — `registerControllers(UsersController)`.
   *    Mounted at `globalPrefix + '/' + own @Controller prefix`.
   *
   * 2. **Tuple `[prefix, controller]`** — `registerControllers(['api/users', UsersController])`.
   *    **IMPORTANT: the string REPLACES the controller's own `@Controller(...)` prefix — it does
   *    NOT prepend to it.** `['api', UsersController]` mounts a `@Controller('users')` class at
   *    `/api`, not `/api/users`, so every tuple registration must repeat the full path.
   *    To compose prefixes instead, use the object form below.
   *
   * 3. **Object group `{ prefix, controllers, mode? }`** —
   *    `registerControllers({ prefix: 'api', controllers: [UsersController] })`.
   *    Registers every entry of `controllers` under `prefix`:
   *    - `mode: 'prepend'` (default) composes the prefixes:
   *      `globalPrefix + '/' + prefix + '/' + own @Controller prefix`
   *      (a `@Controller('users')` class mounts at `/api/users`);
   *    - `mode: 'replace'` replaces each controller's own prefix with `prefix`
   *      (same semantics as the tuple form).
   *
   * The object form is detected only for plain objects with a `controllers` array, so
   * controller classes, instances and tuples keep working unchanged. To mount the whole
   * app under one segment, prefer the `globalPrefix` option (see {@link TMoostOptions}).
   *
   * @param controllers - controllers to register: classes, instances,
   *   `[prefix, controller]` tuples or `{ prefix, controllers, mode? }` groups
   * @returns
   */
  public registerControllers(
    ...controllers: (TObject | TFunction | [string, TObject | TFunction] | TControllersGroup)[]
  ) {
    for (const entry of controllers) {
      if (Array.isArray(entry) && typeof entry[0] === 'string') {
        this.unregisteredControllers.push({
          controller: entry[1],
          replaceOwnPrefix: entry[0],
        })
      } else if (isControllersGroup(entry)) {
        for (const controller of entry.controllers) {
          this.unregisteredControllers.push(
            entry.mode === 'replace'
              ? { controller, replaceOwnPrefix: entry.prefix }
              : { controller, prependPrefix: entry.prefix },
          )
        }
      } else {
        this.unregisteredControllers.push({ controller: entry })
      }
    }
    return this
  }

  public logMappedHandler(
    eventName: string,
    classConstructor: Function,
    method: string,
    stroke?: boolean,
    prefix?: string,
  ) {
    const c = stroke ? '\u001B[9m' : '' // crossed
    const coff = stroke ? '\u001B[29m' : '' // crossed off
    this.logger.info(
      `${prefix || ''}${c}${eventName} ${__DYE_RESET__ + __DYE_DIM__ + __DYE_GREEN__ + c}→ ${
        classConstructor.name
      }.${__DYE_CYAN__ + c}${method}${__DYE_GREEN__}()${coff}`,
    )
  }
}

export interface TMoostAdapterOptions<H, T> {
  prefix: string
  fakeInstance: T
  getInstance: () => Promise<T> | T
  method: keyof T
  handlers: TMoostHandler<H>[]
  getIterceptorHandler: () => InterceptorHandler | undefined
  resolveArgs?: () => Promise<unknown[]> | unknown[]
  controllerName?: string
  logHandler: (eventName: string) => void
  register: (handler: TMoostHandler<TEmpty>, path: string, args: string[]) => void
}

export interface TMoostAdapter<H> {
  name: string
  bindHandler: <T extends TObject = TObject>(
    options: TMoostAdapterOptions<H, T>,
  ) => void | Promise<void>
  onInit?: (moost: Moost) => void | Promise<void>
  /**
   * Called by {@link Moost.init} once **every** adapter's `onInit` is done, in registration
   * order. Start handling events here when that happens inside `init()` (the CLI runs its
   * command): the other adapters are ready whatever the registration order.
   */
  onReady?: (moost: Moost) => void | Promise<void>
  /**
   * Called by {@link Moost.dispose} **before** any `@MoostDispose` instance
   * hook: stop taking new work here (close the server, stop the consumer/engine).
   * Every adapter's `onDispose` starts in registration order without waiting for
   * the previous one (an HTTP server closes only once the WebSocket adapter closed
   * its sockets), then all are awaited; a throwing `onDispose` is
   * logged and collected, never aborts the rest of the shutdown.
   */
  onDispose?: (moost: Moost) => void | Promise<void>
  getProvideRegistry?: () => TProvideRegistry
}
