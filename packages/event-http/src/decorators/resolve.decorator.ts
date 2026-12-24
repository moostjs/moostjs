import type {
  TBodyStreamOptions,
  TCookieAttributes as TCookieAttributesRequired,
} from '@wooksjs/event-http'
import {
  useAuthorization,
  useCookies,
  useHeaders,
  useRequest,
  useResponse,
  useUrlParams,
} from '@wooksjs/event-http'
import type { TFileOptions, TPartsOptions } from '@wooksjs/http-body'
import { useBody } from '@wooksjs/http-body'
import type { TObject, TPipeMetas } from 'moost'
import { getMoostMate, Resolve } from 'moost'

function createRef<T>(getter: () => T, setter: (v: T) => void): { value: T } {
  return new Proxy({} as { value: T }, {
    get: (_target, prop) => (prop === 'value' ? getter() : undefined),
    set: (_target, prop, v) => {
      if (prop === 'value') {
        setter(v)
      }
      return true
    },
  })
}

/**
 * Makes the property a view of the response. Returns its initial value for DI to assign: a
 * property without one writes nothing until the app assigns to it.
 */
function bindRefProp<T>(
  metas: TPipeMetas,
  getter: () => T,
  setter: (v: T) => void,
  toInitial: (value: unknown) => T,
): T | undefined {
  const instance = metas.instance as Record<string | symbol, unknown>
  const initialValue = instance[metas.key]
  // DI assigns what this returns: that `undefined` is not a write of the app
  let skipUndefined = initialValue === undefined
  Object.defineProperty(instance, metas.key, {
    get: getter,
    set: (v: T) => {
      const skip = skipUndefined && v === undefined
      skipUndefined = false
      if (!skip) {
        setter(v)
      }
    },
    configurable: true,
  })
  return initialValue === undefined ? undefined : toInitial(initialValue)
}

/** Resolver of a response ref: `{ value }` for a parameter, a bound property for a property. */
function resolveRef<T>(
  accessors: () => [getter: () => T, setter: (v: T) => void],
  toInitial: (value: unknown) => T,
  label: string,
) {
  return Resolve((metas, level) => {
    const [getter, setter] = accessors()
    if (level === 'PARAM') {
      return createRef(getter, setter)
    }
    if (level === 'PROP' && metas.instance && metas.key) {
      return bindRefProp(metas, getter, setter, toInitial)
    }
  }, label)
}

/**
 * Ref to the Response Status
 * @decorator
 * @paramType TStatusRef
 */
export const StatusRef = () =>
  resolveRef<number>(
    () => {
      const response = useResponse()
      return [() => response.status, (v) => void (response.status = v)]
    },
    (value) => (typeof value === 'number' ? value : 200),
    'statusCode',
  )

/**
 * Ref to the Response Header
 * @decorator
 * @param name - header name
 * @paramType THeaderRef
 */
export const HeaderRef = (name: string) =>
  resolveRef<string | string[] | undefined>(
    () => {
      const response = useResponse()
      return [() => response.getHeader(name), (v) => void response.setHeader(name, v as string)]
    },
    (value) => (typeof value === 'string' ? value : ''),
    name,
  )

/**
 * Ref to the Response Cookie
 * @decorator
 * @param name - cookie name
 * @paramType TCookieRef
 */
export const CookieRef = (name: string) =>
  resolveRef<string | undefined>(
    () => {
      const response = useResponse()
      return [
        () => response.getCookie(name)?.value,
        // keeps the attributes set before: `HttpOnly` must not get lost
        (v) => void response.setCookie(name, v ?? '', response.getCookie(name)?.attrs),
      ]
    },
    (value) => (typeof value === 'string' ? value : ''),
    name,
  )

/**
 * Ref to the Response Cookie Attributes
 * @decorator
 * @param name - cookie name
 * @paramType TCookieAttributes
 */
export const CookieAttrsRef = (name: string) =>
  resolveRef<TCookieAttributes>(
    () => {
      const response = useResponse()
      return [
        () => response.getCookie(name)?.attrs ?? {},
        (v) => void response.setCookie(name, response.getCookie(name)?.value ?? '', v),
      ]
    },
    (value) => (typeof value === 'object' ? (value as TCookieAttributes) : {}),
    name,
  )

/**
 * Parse Authorisation Header
 * @decorator
 * @param name - define what to take from the Auth header
 * @paramType string
 */
export function Authorization(name: 'username' | 'password' | 'bearer' | 'raw' | 'type') {
  return Resolve(() => {
    const auth = useAuthorization()
    switch (name) {
      case 'username': {
        return auth.is('basic') ? auth.basicCredentials()?.username : undefined
      }
      case 'password': {
        return auth.is('basic') ? auth.basicCredentials()?.password : undefined
      }
      case 'bearer': {
        return auth.is('bearer') ? auth.authorization : undefined
      }
      case 'raw': {
        return auth.credentials()
      }
      case 'type': {
        return auth.type()
      }
      default: {
        return undefined
      }
    }
  }, 'authorization')
}

/**
 * Get Request Header Value
 * @decorator
 * @param name - header name
 * @paramType string
 */
export function Header(name: string) {
  return Resolve(() => {
    const headers = useHeaders()
    return headers[name]
  }, `header: ${name}`)
}

/**
 * Get Request Cookie Value
 * @decorator
 * @param name - cookie name
 * @paramType string
 */
export function Cookie(name: string) {
  return Resolve(() => useCookies().getCookie(name), `cookie: ${name}`)
}

/**
 * Get Query Item value or the whole parsed Query as an object.
 *
 * Without `name`, resolves the parsed query — `{}` when the request has no query string.
 * With `name`, resolves that item's value, or `undefined` when it is absent.
 * @decorator
 * @param name - query item name (optional)
 * @paramType string | object
 */
export function Query(name?: string): ParameterDecorator {
  const isItem = !!name
  const _name = isItem ? name : 'Query'
  return getMoostMate().apply(
    getMoostMate().decorate('paramSource', isItem ? 'QUERY_ITEM' : 'QUERY'),
    getMoostMate().decorate('paramName', _name),
    Resolve(() => {
      const { toJson, params } = useUrlParams()
      if (isItem) {
        const p = params()
        const value = p.get(name)
        return value === null ? undefined : value
      }
      return toJson() as TObject
    }, _name),
  )
}

/**
 * Get Requested URL
 * @decorator
 * @paramType string
 */
export function Url() {
  return Resolve(() => useRequest().url || '', 'url')
}

/**
 * Get Requested HTTP Method
 * @decorator
 * @paramType string
 */
export function Method() {
  return Resolve(() => useRequest().method, 'http_method')
}

/**
 * Get Raw Request Instance
 * @decorator
 * @paramType IncomingMessage
 */
export function Req() {
  return Resolve(() => useRequest().raw, 'request')
}

/**
 * Get Raw Response Instance
 * @decorator
 * @param opts (optional) { passthrough: boolean }
 * @paramType ServerResponse
 */
export function Res(opts?: { passthrough: boolean }) {
  return Resolve(() => useResponse().getRawRes(opts?.passthrough), 'response')
}

/**
 * Get Request Unique Identificator (UUID)
 * @decorator
 * @paramType string
 */
export function ReqId() {
  return Resolve(() => useRequest().reqId(), 'reqId')
}

/**
 * Get the client IP address.
 *
 * Without arguments it follows the app's `trustProxy` setting (`new MoostHttp({ trustProxy })`):
 * the socket peer when no proxy is trusted (the default), else the right-most untrusted
 * `X-Forwarded-For` / `Forwarded` hop. IPv4-mapped addresses are returned as plain IPv4;
 * `''` when the client is unknown (an in-process `fetch()` without a peer, a malformed
 * forwarding entry from a trusted proxy).
 *
 * @param opts - **Deprecated:** `{ trustProxy: true }` trusts exactly ONE proxy hop (the
 *   right-most `X-Forwarded-For` entry, no longer the forgeable left-most one);
 *   `{ trustProxy: false }` returns the socket peer. Configure `trustProxy` on `MoostHttp`
 *   instead and use `@Ip()`.
 * @decorator
 * @paramType string
 */
export function Ip(opts?: { trustProxy: boolean }) {
  return Resolve(() => (opts ? useRequest().getIp(opts) : useRequest().getIp()), 'ip')
}

/**
 * Get the raw address list: the socket peer and every `X-Forwarded-For` entry, unvalidated
 * (client-forgeable — use `@Ip()` for the client address).
 * @decorator
 * @paramType { remoteIp: string, forwarded: string[] }
 */
export function IpList() {
  return Resolve(() => useRequest().getIpList(), 'ipList')
}

/**
 * Get Parsed Request Body
 * @decorator
 * @paramType object | string | unknown
 */
export function Body() {
  return getMoostMate().apply(
    getMoostMate().decorate('paramSource', 'BODY'),
    Resolve(() => useBody().parseBody(), 'body'),
  )
}

/**
 * Get Raw Request Body Buffer
 * @decorator
 * @paramType Promise<Buffer>
 */
export function RawBody() {
  return Resolve(() => useBody().rawBody(), 'body')
}

/**
 * The one uploaded file, read from the client as you consume it: the first file of a form (or that
 * of `field`), or the whole body when the client sent the file itself. A form without it is a 400.
 *
 * Larger than `maxSize` is a 413 (default: the body size limit, see `@BodySizeLimit`). Guards run
 * before anything is read.
 *
 * @decorator
 * @param opts - Name of the form field, or options (`field`, `maxSize`, `readTimeoutMs`)
 * @paramType BodyPart
 *
 * @example
 * ```ts
 * @Post('documents')
 * async upload(@UploadedFile({ maxSize: 50_000_000 }) file: BodyPart) {
 *   const id = randomUUID()
 *   return { id, bytes: await file.saveTo(join(UPLOADS, id)), name: file.filename }
 * }
 * ```
 */
export function UploadedFile(opts?: string | TFileOptions): ParameterDecorator {
  const options = typeof opts === 'string' ? { field: opts } : opts
  return getMoostMate().apply(
    getMoostMate().decorate('paramSource', 'FILE'),
    getMoostMate().decorate('paramName', options?.field ?? 'file'),
    Resolve(() => useBody().file(options), 'file'),
  )
}

/**
 * The fields and files of a `multipart/form-data` body, one after the other, as they arrive.
 * Any other content type is a 415.
 *
 * @decorator
 * @param opts - Limits (`maxSize`, `maxPartSize`, `maxParts`, `readTimeoutMs`)
 * @paramType AsyncIterable<BodyPart>
 */
export function FormParts(opts?: TPartsOptions): ParameterDecorator {
  return getMoostMate().apply(
    getMoostMate().decorate('paramSource', 'FORM_PARTS'),
    Resolve(() => useBody().parts(opts), 'parts'),
  )
}

/**
 * The request body as a stream, for bodies too large to keep in memory.
 *
 * @decorator
 * @param opts - `maxSize` (default: the body size limit) and `readTimeoutMs`
 * @paramType Readable
 */
export function BodyStream(opts?: TBodyStreamOptions): ParameterDecorator {
  return getMoostMate().apply(
    getMoostMate().decorate('paramSource', 'BODY_STREAM'),
    Resolve(() => useRequest().bodyStream(opts), 'body'),
  )
}

/** Reactive ref for reading/writing the response status code. */
export interface TStatusRef {
  value: number
}

/** Reactive ref for reading/writing a response header value. */
export interface THeaderRef {
  value: string | string[] | undefined
}

/** Partial cookie attributes (all optional). */
export type TCookieAttributes = Partial<TCookieAttributesRequired>

/** Reactive ref for reading/writing a response cookie. */
export interface TCookieRef {
  value: string
  attrs?: TCookieAttributes
}
