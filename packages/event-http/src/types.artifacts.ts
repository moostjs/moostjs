import { Authenticate, AuthGuard, defineAuthGuard } from './auth-guard'
import type { TMoostHttpOptions } from './event-http'

/** One transport: a guard runs only with its credential. */
export const oneTransport = defineAuthGuard({ bearer: {} }, ({ bearer }) => ({
  length: bearer.length,
}))

/** Several: any one of them may be missing. */
export const twoTransports = defineAuthGuard({ bearer: {}, basic: {} }, ({ bearer, basic }) => {
  // @ts-expect-error -- the request may have brought `basic`
  const length: () => number = () => bearer.length
  // @ts-expect-error -- the request may have brought `bearer`
  const username: () => string = () => basic.username
  return { bearer: bearer?.length, basic: basic?.username, unsafe: [length, username].length }
})

export const httpOptions: TMoostHttpOptions = {
  // @ts-expect-error -- Moost handles a route miss itself, this would be ignored
  onNotFound: () => 'mine',
}

/** A class with one transport, and one with two. */
class KeyGuard extends AuthGuard<{ apiKey: { name: string; in: 'header' } }> {
  handle({ apiKey }: { apiKey: string }) {
    return apiKey.length
  }
}
class EitherGuard extends AuthGuard<{ bearer: {}; cookie: { name: string } }> {
  handle({ bearer, cookie }: { bearer?: string; cookie?: string }) {
    return bearer ?? cookie
  }
}
export const guards = [
  Authenticate(KeyGuard),
  Authenticate(EitherGuard),
  // @ts-expect-error -- no guard
  Authenticate(Date),
]
