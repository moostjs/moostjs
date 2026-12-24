import { describe, expect, it } from 'vitest'

import {
  defineAfterInterceptor,
  defineBeforeInterceptor,
  defineErrorInterceptor,
  defineInterceptor,
} from '../define'
import { Intercept } from '../decorators'
import { getMoostMate } from '../metadata/moost-metadata'

describe('names of functional interceptors', () => {
  const nameOf = (...args: Parameters<typeof Intercept>) => {
    @Intercept(...args)
    class Target {}
    return getMoostMate().read(Target)?.interceptors?.[0].name
  }

  it('is the name of the hook function', () => {
    const measure = () => {}
    expect(nameOf(defineBeforeInterceptor(function requireAdmin() {}))).toBe('requireAdmin')
    expect(nameOf(defineAfterInterceptor(measure))).toBe('measure')
    expect(nameOf(defineErrorInterceptor(measure))).toBe('measure')
    expect(nameOf(defineInterceptor({ before() {}, after: measure }))).toBe('measure')
  })

  it('stays <anonymous> when nothing has a name, and a given name wins', () => {
    expect(nameOf(defineBeforeInterceptor(() => {}))).toBe('<anonymous>')
    expect(nameOf(defineInterceptor({ before() {}, error: () => {} }))).toBe('<anonymous>')
    expect(nameOf(defineInterceptor({ before() {}, _name: 'mine' }))).toBe('mine')
    expect(
      nameOf(
        defineBeforeInterceptor(function f() {}),
        undefined,
        'given',
      ),
    ).toBe('given')
  })
})
