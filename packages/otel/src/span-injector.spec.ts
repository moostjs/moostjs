import type { Span } from '@opentelemetry/api'
import { trace } from '@opentelemetry/api'
import {
  createEventContext,
  current,
  Description,
  forkEventContext,
  getMoostMate,
  run,
  setControllerContext,
} from 'moost'
import { describe, expect, it, vi } from 'vitest'

import { useOtelContext } from './context'
import { OtelIgnoreMeter, OtelIgnoreSpan } from './otel.decorators'
import { SpanInjector } from './span-injector'

const logger = { info() {}, warn() {}, error() {}, debug() {} }

class SourceController {
  close() {}
}

function fakeSpan() {
  return {
    setAttributes: vi.fn(),
    updateName: vi.fn(),
    spanContext: () => ({ traceId: 't', spanId: 's', traceFlags: 1 }),
  } as unknown as Span & {
    setAttributes: ReturnType<typeof vi.fn>
    updateName: ReturnType<typeof vi.fn>
  }
}

describe('SpanInjector — nested invocations', () => {
  it("a child context's routing / controller hooks never rename or re-attribute the parent's span", () => {
    const injector = new SpanInjector()
    const span = fakeSpan()
    createEventContext({ logger }, () => {
      useOtelContext().registerSpan(span)
      setControllerContext(new SourceController(), 'close', '/view/query')

      const child = forkEventContext()
      run(child, () => {
        setControllerContext(new SourceController(), 'close', '/source/close')
        injector.hook('POST', 'Handler:routed', '/source/close')
        injector.hook('POST', 'Controller:registered')
        injector.hook('POST', 'Handler:not_found')
      })
      expect(span.updateName).not.toHaveBeenCalled()
      expect(span.setAttributes).not.toHaveBeenCalled()

      // the event's own hooks still name its span
      injector.hook('GET', 'Handler:routed', '/view/query')
      injector.hook('GET', 'Controller:registered')
      expect(span.setAttributes).toHaveBeenCalledTimes(1)
      expect(span.updateName).toHaveBeenCalledTimes(1)
    })
  })

  it('takes its tracer when a span starts, so a provider registered after the import records it', () => {
    const startSpan = vi.fn(() => Object.assign(fakeSpan(), { end() {} }))
    const getTracer = vi.spyOn(trace, 'getTracer').mockReturnValue({ startSpan } as never)
    try {
      createEventContext({ logger }, () => new SpanInjector().with('Handler:test', () => undefined))
      expect(startSpan).toHaveBeenCalledTimes(1)
    } finally {
      getTracer.mockRestore()
    }
  })

  it('registerSpan keeps the span on the registering context — a child event never overwrites its parent span', () => {
    const parentSpan = fakeSpan()
    const childSpan = fakeSpan()
    createEventContext({ logger }, () => {
      const parent = current()
      useOtelContext().registerSpan(parentSpan)
      createEventContext({ logger, parent }, () => {
        useOtelContext().registerSpan(childSpan)
        expect(useOtelContext().getSpan()).toBe(childSpan)
      })
      expect(useOtelContext(parent).getSpan()).toBe(parentSpan)
    })
  })
})

describe('SpanInjector — handler metadata', () => {
  @OtelIgnoreMeter()
  class MetaController {
    @OtelIgnoreSpan()
    @Description('ignored one')
    ignored() {}

    @Description('traced one')
    traced() {}
  }

  it('reads class + method otel metadata per (class, method), once', () => {
    const injector = new SpanInjector()
    const controller = new MetaController()
    createEventContext({ logger }, () => {
      setControllerContext(controller, 'ignored', '/ignored')
      expect(injector.getIgnoreSpan()).toBe(true)
      const chm = injector.getControllerHandlerMeta()
      expect(chm.ignoreSpan).toBe(true)
      expect(chm.ignoreMeter).toBe(true)
      expect(chm.attrs).toMatchObject({
        'moost.controller': 'MetaController',
        'moost.handler': 'ignored',
        'moost.handler_description': 'ignored one',
        'moost.ignore': true,
        'moost.route': '/ignored',
      })

      setControllerContext(controller, 'traced', '/traced')
      expect(injector.getIgnoreSpan()).toBeFalsy()
      expect(injector.getControllerHandlerMeta().attrs['moost.handler_description']).toBe(
        'traced one',
      )

      // cached: repeated lookups (every span of every event) read no metadata
      const readSpy = vi.spyOn(getMoostMate(), 'read')
      try {
        for (let i = 0; i < 3; i++) {
          injector.getIgnoreSpan()
          injector.getControllerHandlerMeta()
        }
        expect(readSpy).not.toHaveBeenCalled()
      } finally {
        readSpy.mockRestore()
      }
    })
  })
})
