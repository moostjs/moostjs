import { defineAuthGuard } from './auth-guard'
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
