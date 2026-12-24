import { useRequest } from '@wooksjs/event-http'
import { defineBeforeInterceptor, Intercept, TInterceptorPriority } from 'moost'
import type { EventContext, TInterceptorDef } from 'moost'

import { forHttpEvents } from './http-only'

const limitInterceptor = (name: string, limit: (ctx: EventContext) => void): TInterceptorDef => ({
  ...defineBeforeInterceptor(forHttpEvents(limit), TInterceptorPriority.BEFORE_ALL),
  _name: name,
})

/**
 * Creates an interceptor that sets the maximum allowed inflated body size in bytes.
 * Non-HTTP events are left alone.
 *
 * @param n - Maximum body size in bytes after decompression.
 * @returns Interceptor def to enforce the limit.
 */
export const globalBodySizeLimit = (n: number) =>
  limitInterceptor('globalBodySizeLimit', (ctx) => {
    useRequest(ctx).setMaxInflated(n)
  })

/**
 * Creates an interceptor that sets the maximum allowed compressed body size in bytes.
 * Non-HTTP events are left alone.
 *
 * @param n - Maximum body size in bytes before decompression.
 * @returns Interceptor def to enforce the limit.
 */
export const globalCompressedBodySizeLimit = (n: number) =>
  limitInterceptor('globalCompressedBodySizeLimit', (ctx) => {
    useRequest(ctx).setMaxCompressed(n)
  })

/**
 * Creates an interceptor that sets the timeout for reading the request body.
 * Non-HTTP events are left alone.
 *
 * @param n - Timeout in milliseconds.
 * @returns Interceptor def to enforce the timeout.
 */
export const globalBodyReadTimeoutMs = (n: number) =>
  limitInterceptor('globalBodyReadTimeoutMs', (ctx) => {
    useRequest(ctx).setReadTimeoutMs(n)
  })

/**
 * Decorator to limit the maximum inflated body size for the request. Default: 10 MB
 *
 * @param n - Maximum body size in bytes after decompression.
 */
export const BodySizeLimit = (n: number) => Intercept(globalBodySizeLimit(n))

/**
 * Decorator to limit the maximum compressed body size for the request. Default: 1 MB
 *
 * @param n - Maximum body size in bytes before decompression.
 */
export const CompressedBodySizeLimit = (n: number) => Intercept(globalCompressedBodySizeLimit(n))

/**
 * Decorator to set a timeout (in milliseconds) for reading the request body. Default: 10 s
 *
 * @param n - Timeout duration in milliseconds.
 */
export const BodyReadTimeoutMs = (n: number) => Intercept(globalBodyReadTimeoutMs(n))
