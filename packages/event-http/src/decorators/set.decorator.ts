import type { TCookieAttributesInput } from '@wooksjs/event-http'
import { getDefaultHttpStatus, HttpError, useRequest, useResponse } from '@wooksjs/event-http'
import type { EventContext } from '@wooksjs/event-core'
import type { TInterceptorDef } from 'moost'
import { Intercept, TInterceptorPriority } from 'moost'

import { setUnlessSet } from '../default-headers'
import { forHttpEvents } from './http-only'

/** The status the response is sent with when the handler chain ends with `value`. */
function sentStatus(ctx: EventContext, value: unknown): number {
  if (value instanceof Error) {
    return value instanceof HttpError ? value.body.statusCode : 500
  }
  const response = useResponse(ctx)
  if (response.status) {
    return response.status
  }
  const body = value ?? response.body
  return body instanceof globalThis.Response
    ? body.status
    : getDefaultHttpStatus(
        useRequest(ctx).method,
        body !== undefined && body !== null && body !== '',
      )
}

const setHeaderInterceptor = (
  name: string,
  value: string,
  opts?: { force?: boolean; status?: number; when?: 'always' | 'error' | 'ok' },
): TInterceptorDef => {
  const cb = forHttpEvents((ctx, result) => {
    if (opts?.status && opts.status !== sentStatus(ctx, result)) {
      return
    }
    if (opts?.force) {
      useResponse(ctx).setHeader(name, value)
    } else {
      setUnlessSet(ctx, name, value)
    }
  })
  // a status alone selects the responses, successful or not
  const when = opts?.when ?? (opts?.status ? 'always' : 'ok')
  const def: TInterceptorDef = {
    // hooks run in reverse: the first interceptor sees the final status, a guard's 401 included
    priority:
      opts?.status && when === 'always'
        ? TInterceptorPriority.BEFORE_ALL
        : TInterceptorPriority.AFTER_ALL,
  }
  if (when !== 'error') {
    def.after = cb
  }
  if (when !== 'ok') {
    def.error = cb
  }
  return def
}

/**
 * Set Header for Request Handler
 *
 * Replaces the same header of the app's `defaultHeaders`. A header that the handler or an
 * interceptor has set stays, unless you pass `force`.
 *
 * ```ts
 * import { Get, SetHeader } from '@moostjs/event-http';
 * import { Controller } from 'moost';
 *
 * @Controller()
 * export class ExampleController {
 *   @Get('test')
 *   // setting header for request handler
 *   @SetHeader('x-server', 'my-server')
 *   testHandler() {
 *     return '...'
 *   }
 * }
 * ```
 *
 * ```ts
 * import { Get, SetHeader } from '@moostjs/event-http';
 * import { Controller } from 'moost';
 *
 * @Controller()
 * export class ExampleController {
 *   @Get('test')
 *   // setting header only if the response is sent with status 400, a thrown error included
 *   @SetHeader('x-hint', 'see /docs', { status: 400 })
 *   testHandler() {
 *     return '...'
 *   }
 * }
 * ```
 *
 * @param name  name of header
 * @param value value for header
 * @param options options { status?: number, force?: boolean, when?: 'ok' | 'error' | 'always' };
 *   `when` defaults to `'ok'` (successful responses), with `status` to `'always'`
 */
export function SetHeader(...args: Parameters<typeof setHeaderInterceptor>) {
  return Intercept(setHeaderInterceptor(...args), undefined, 'SetHeader')
}

const setCookieInterceptor = (
  name: string,
  value: string,
  attrs?: TCookieAttributesInput,
): TInterceptorDef => ({
  after: forHttpEvents((ctx) => {
    const response = useResponse(ctx)
    if (!response.getCookie(name)) {
      response.setCookie(name, value, attrs)
    }
  }),
  priority: TInterceptorPriority.AFTER_ALL,
})

/**
 * Set Cookie for Request Handler
 * ```ts
 * import { Get, SetCookie } from '@moostjs/event-http';
 * import { Controller } from 'moost';
 *
 * @Controller()
 * export class ExampleController {
 *   @Get('test')
 *   // setting 'my-cookie' = 'value' with maxAge of 10 minutes
 *   @SetCookie('my-cookie', 'value', { maxAge: '10m' })
 *   testHandler() {
 *     return '...'
 *   }
 * }
 * ```
 *
 * @param name  name of cookie
 * @param value value for cookie
 * @param attrs cookie attributes
 */
export function SetCookie(...args: Parameters<typeof setCookieInterceptor>) {
  return Intercept(setCookieInterceptor(...args), undefined, 'SetCookie')
}

const setStatusInterceptor = (code: number, opts?: { force?: boolean }): TInterceptorDef => ({
  after: forHttpEvents((ctx) => {
    const response = useResponse(ctx)
    if (!response.status || opts?.force) {
      response.status = code
    }
  }),
  priority: TInterceptorPriority.AFTER_ALL,
})

/**
 * Set Response Status for Request Handler
 *
 * ```ts
 * import { Get, SetStatus } from '@moostjs/event-http';
 * import { Controller } from 'moost';
 *
 * @Controller()
 * export class ExampleController {
 *   @Get('test')
 *   @SetStatus(201)
 *   testHandler() {
 *     return '...'
 *   }
 * }
 * ```
 * @param code number
 * @param opts optional { force?: boolean }
 */
export function SetStatus(...args: Parameters<typeof setStatusInterceptor>) {
  return Intercept(setStatusInterceptor(...args), undefined, 'SetStatus')
}
