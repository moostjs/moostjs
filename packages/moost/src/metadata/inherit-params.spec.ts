import { describe, expect, it } from 'vitest'

import { Inherit } from '../decorators/inherit.decorator'
import { getMoostMate } from '.'

// WHY: a decorator on an override (a guard, a label) made moost go by the override's own list of
// parameters: `...args` lost all but the first, and an override that did not repeat the class of a
// parameter lost the type by which the pipes validate.

const mate = getMoostMate()
const Handler = () => mate.decorate('handlers', { type: 'TEST', path: '' }, true)
const Mark = () => mate.decorate('description', 'own')
const From = (source: string) => mate.decorate('paramSource', source)
/** What a compiler emits for the parameters: tsc, swc and oxc do not agree on all of them. */
const Emitted = (...types: unknown[]): MethodDecorator =>
  (Reflect as any).metadata('design:paramtypes', types)

/** For a rest parameter: oxfmt deletes a decorator written on it, and oxc emits none. */
const OnParam =
  (index: number, decorator: ParameterDecorator): MethodDecorator =>
  (target, key) => {
    decorator(target, key, index)
  }

class Dto {
  note = ''
}
class OwnDto extends Dto {
  own = ''
}
interface TDto {
  note: string
}

class Base {
  @Handler()
  run(@From('ROUTE') id: string, @From('BODY') dto: Dto, @From('QUERY') page: number): unknown {
    return [id, dto, page]
  }
}

const ID = { paramSource: 'ROUTE', type: String }
const DTO = { paramSource: 'BODY', type: Dto }
const PAGE = { paramSource: 'QUERY', type: Number }
const params = (ctor: Function, method = 'run') => mate.read(ctor, method)?.params

describe('the parameters of a decorated override', () => {
  it('are all those of the base for `...args`', () => {
    @Inherit()
    class Typed extends Base {
      @Mark()
      override run(...args: Parameters<Base['run']>) {
        return super.run(...args)
      }
    }
    @Inherit()
    class Loose extends Base {
      @Mark()
      override run(...args: any[]) {
        return args
      }
    }
    expect(params(Typed)).toEqual([ID, DTO, PAGE])
    expect(params(Loose)).toEqual([ID, DTO, PAGE])
    expect(mate.read(Typed, 'run')?.description).toBe('own')
  })

  it.each([
    ['tsc: any[], a tuple, Parameters<…>', [Object]],
    ['swc, oxc: any[], a tuple', [Array]],
    ['a circular import', [undefined]],
  ])('are all those of the base for `...args`, emitted by %s', (_, types) => {
    @Inherit()
    class Leaf extends Base {
      @Mark()
      @Emitted(...types)
      override run(...args: any[]) {
        return args
      }
    }
    expect(params(Leaf)).toEqual([ID, DTO, PAGE])
  })

  it('keep those of the base behind named ones for `first, ...rest`', () => {
    @Inherit()
    class Leaf extends Base {
      @Mark()
      override run(id: string, ...rest: any[]) {
        return [id, rest]
      }
    }
    @Inherit()
    class OwnFirst extends Base {
      @Mark()
      override run(@From('HEADER') id: string, ...rest: any[]) {
        return [id, rest]
      }
    }
    expect(params(Leaf)).toEqual([ID, DTO, PAGE])
    expect(params(OwnFirst)).toEqual([{ paramSource: 'HEADER', type: String }, DTO, PAGE])
  })

  it('keep the type of the base where their own names no class', () => {
    @Inherit()
    class Leaf extends Base {
      @Mark()
      override run(id: any, dto: TDto, page: number) {
        return [id, dto, page]
      }
    }
    @Inherit()
    class Destructured extends Base {
      @Mark()
      override run(id: string, { note }: TDto = { note: '' }, page = 1) {
        return [id, note, page]
      }
    }
    expect(params(Leaf)).toEqual([ID, DTO, PAGE])
    expect(params(Destructured)).toEqual([ID, DTO, PAGE])
  })

  it('have their own type where it names a class', () => {
    @Inherit()
    class Leaf extends Base {
      @Mark()
      override run(id = '', dto: OwnDto = new OwnDto(), page = 1) {
        return [id, dto, page]
      }
    }
    expect(params(Leaf)).toEqual([ID, { ...DTO, type: OwnDto }, PAGE])
  })

  it('are only its own where it has decorators on them', () => {
    @Inherit()
    class Leaf extends Base {
      @Mark()
      override run(@From('HEADER') id: any, @From('RAW') dto: any, page: number) {
        return [id, dto, page]
      }
    }
    @Inherit()
    class Rest extends Base {
      @Mark()
      @OnParam(0, From('ALL'))
      override run(...args: any[]) {
        return args
      }
    }
    expect(params(Leaf)).toMatchObject([
      { paramSource: 'HEADER', type: Object },
      { paramSource: 'RAW', type: Object },
      PAGE,
    ])
    expect(params(Rest)).toHaveLength(1)
    expect(params(Rest)).toMatchObject([{ paramSource: 'ALL' }])
  })

  it('are not more than it declares', () => {
    @Inherit()
    class Fewer extends Base {
      @Mark()
      override run(id: string) {
        return id
      }
    }
    @Inherit()
    class None extends Base {
      @Mark()
      override run() {
        return []
      }
    }
    @Inherit()
    class More extends Base {
      @Mark()
      override run(id: string, dto: Dto, page: number, @From('HEADER') extra?: string) {
        return [id, dto, page, extra]
      }
    }
    expect(params(Fewer)).toEqual([ID])
    expect(params(None)).toEqual([])
    expect(params(More)).toEqual([ID, DTO, PAGE, { paramSource: 'HEADER', type: String }])
  })

  it('go through several levels', () => {
    @Inherit()
    class Middle extends Base {
      @Mark()
      override run(...args: Parameters<Base['run']>) {
        return super.run(...args)
      }
    }
    @Inherit()
    class Leaf extends Middle {
      @Mark()
      override run(id: string, dto: any, page: number) {
        return super.run(id, dto, page)
      }
    }
    @Inherit()
    class Last extends Leaf {
      @Mark()
      override run(...args: Parameters<Base['run']>) {
        return super.run(...args)
      }
    }
    expect(params(Leaf)).toEqual([ID, DTO, PAGE])
    expect(params(Last)).toEqual([ID, DTO, PAGE])
  })

  it('are the same with @Inherit() on the method only', () => {
    class Leaf extends Base {
      @Inherit()
      @Mark()
      override run(...args: Parameters<Base['run']>) {
        return super.run(...args)
      }
    }
    expect(params(Leaf)).toEqual([ID, DTO, PAGE])
  })

  it('are only its own with @Inherit(false), and without @Inherit()', () => {
    @Inherit()
    class Out extends Base {
      @Inherit(false)
      @Mark()
      override run(...args: Parameters<Base['run']>) {
        return super.run(...args)
      }
    }
    class Plain extends Base {
      @Mark()
      override run(...args: Parameters<Base['run']>) {
        return super.run(...args)
      }
    }
    expect(params(Out)).toEqual([{ type: Object }])
    expect(params(Plain)).toEqual([{ type: Object }])
  })

  it('of the base and of a sibling stay as they are', () => {
    @Inherit()
    class Leaf extends Base {
      @Mark()
      override run(id: any, dto: any, page: any) {
        return [id, dto, page]
      }
    }
    params(Leaf)
    // Every decorator clears mate's cache: the second read merges again, from the own metadata.
    @Mark()
    class Other {}
    expect(Other).toBeDefined()
    expect(params(Leaf)).toEqual([ID, DTO, PAGE])
    expect(params(Base)).toEqual([ID, DTO, PAGE])
  })
})
