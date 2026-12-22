// oxlint-disable unicorn/no-thenable -- lazy thenables are the case under test
import type { Span } from '@opentelemetry/api'
import { context, createTraceState, SpanStatusCode, trace } from '@opentelemetry/api'
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from '@opentelemetry/sdk-trace-base'
import { createEventContext } from 'moost'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { useOtelContext, useOtelPropagation } from './context'
import { SpanInjector } from './span-injector'
import { AlsContextManager } from './tests/als-context-manager.artifacts'
import { withSpan } from './utils'

const logger = { info() {}, warn() {}, error() {}, debug() {} }
const traceId = '0af7651916cd43dd8448eb211c80319c'
const spanId = 'b7ad6b7169203331'

const exporter = new InMemorySpanExporter()
const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] })

beforeAll(() => {
  context.setGlobalContextManager(new AlsContextManager())
  trace.setGlobalTracerProvider(provider)
})
beforeEach(() => {
  exporter.reset()
})
afterAll(() => {
  trace.disable()
  context.disable()
})

describe('propagation headers', () => {
  const headersOf = (spanContext: Partial<ReturnType<Span['spanContext']>>) =>
    createEventContext({ logger }, () => {
      const span = {
        spanContext: () => ({ traceId, spanId, traceFlags: 1, ...spanContext }),
      } as unknown as Span
      useOtelContext().registerSpan(span)
      expect(useOtelPropagation().headers).toEqual(useOtelContext().getPropagationHeaders())
      return useOtelContext().getPropagationHeaders()
    })

  it('traceparent and tracestate are valid W3C header strings', () => {
    expect(headersOf({ traceState: createTraceState('vendor=value,other=1') })).toEqual({
      traceparent: `00-${traceId}-${spanId}-01`,
      tracestate: 'vendor=value,other=1',
    })
    expect(headersOf({ traceFlags: 0 })).toEqual({ traceparent: `00-${traceId}-${spanId}-00` })
    expect(headersOf({ traceState: createTraceState() })).toEqual({
      traceparent: `00-${traceId}-${spanId}-01`,
    })
  })
})

describe('withSpan', () => {
  it('runs a lazy thenable once, inside the span, and ends the span when it settles', async () => {
    let runs = 0
    let activeDuringRun: Span | undefined
    // a query builder: every `then` executes it
    const query = {
      then(resolve: (rows: string[]) => void) {
        runs++
        activeDuringRun = trace.getActiveSpan()
        setTimeout(() => resolve(['row']), 5)
      },
    }

    const pending = withSpan({ name: 'query' }, () => query as unknown as Promise<string[]>)
    expect(exporter.getFinishedSpans()).toEqual([])
    expect(await pending).toEqual(['row'])
    expect(runs).toBe(1)
    const [span] = exporter.getFinishedSpans()
    expect(span.name).toBe('query')
    expect(activeDuringRun?.spanContext().spanId).toBe(span.spanContext().spanId)
  })

  it('records the failure of a thenable', async () => {
    const query = {
      then(_resolve: unknown, reject: (error: Error) => void) {
        reject(new Error('no such table'))
      },
    }
    await expect(
      withSpan({ name: 'query' }, () => query as unknown as Promise<unknown>),
    ).rejects.toThrow('no such table')
    expect(exporter.getFinishedSpans()[0].status).toEqual({
      code: SpanStatusCode.ERROR,
      message: 'no such table',
    })
  })
})

describe('SpanInjector: a returned Error', () => {
  it('marks the span as failed, like a thrown one', () => {
    const injector = new SpanInjector()
    createEventContext({ logger }, () => {
      injector.with('Handler:/a' as 'Handler', () => new Error('refused'))
    })
    const [span] = exporter.getFinishedSpans()
    expect(span.events.map((e) => e.name)).toEqual(['exception'])
    expect(span.status).toEqual({ code: SpanStatusCode.ERROR, message: 'refused' })
  })
})
