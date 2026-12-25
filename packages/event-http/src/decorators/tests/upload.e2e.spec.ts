import { mkdtemp, readFile, rm } from 'node:fs/promises'
import type { Server } from 'node:http'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Readable } from 'node:stream'

import { clearGlobalWooks, Controller, Moost } from 'moost'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { Authenticate, defineAuthGuard } from '../../auth-guard'
import { MoostHttp } from '../../event-http'
import { BodyPart, HttpError } from '../../index'
import { Post } from '../http-method.decorator'
import { BodySizeLimit } from '../limits.decorator'
import { BodyStream, FormParts, UploadedFile } from '../resolve.decorator'

let dir: string
let calls = 0

const guard = defineAuthGuard({ bearer: { format: 'token' } }, (t) => {
  if (t.bearer !== 'good') {
    throw new HttpError(401)
  }
})

@Controller()
class UploadController {
  @Post('file')
  async file(@UploadedFile() file: BodyPart) {
    const bytes = await file.saveTo(join(dir, 'file'))
    return {
      bytes,
      name: file.filename ?? null,
      type: file.contentType,
      part: file.constructor === BodyPart,
    }
  }

  @Post('field')
  async field(@UploadedFile('doc') file: BodyPart) {
    return { text: await file.text() }
  }

  @Post('small')
  async small(@UploadedFile({ field: 'doc', maxSize: 300 }) file: BodyPart) {
    return { text: await file.text() }
  }

  @Post('parts')
  async parts(@FormParts({ maxParts: 3 }) parts: AsyncIterable<BodyPart>) {
    const out: Record<string, string> = {}
    for await (const part of parts) {
      out[part.name] = await part.text()
    }
    return out
  }

  @Post('stream')
  async stream(@BodyStream() body: Readable) {
    let bytes = 0
    for await (const chunk of body) {
      bytes += (chunk as Buffer).length
    }
    return { bytes }
  }

  @Post('limited')
  @BodySizeLimit(10)
  async limited(@BodyStream() body: Readable) {
    return this.stream(body)
  }

  @Post('guarded')
  @Authenticate(guard)
  async guarded(@UploadedFile() file: BodyPart) {
    calls++
    return { text: await file.text() }
  }
}

let http: MoostHttp
let server: Server
let port: number

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'moost-upload-'))
  clearGlobalWooks()
  const app = new Moost()
  http = new MoostHttp()
  app.adapter(http)
  app.registerControllers(UploadController)
  await http.listen(0, '127.0.0.1')
  await app.init()
  server = http.getHttpApp().getServer() as Server
  port = (server.address() as AddressInfo).port
})

afterAll(async () => {
  server.closeAllConnections()
  server.close()
  await rm(dir, { recursive: true, force: true })
})

async function post(path: string, body: BodyInit, headers?: Record<string, string>) {
  const res = await fetch(`http://127.0.0.1:${port}/${path}`, { method: 'POST', body, headers })
  return { status: res.status, json: (await res.json()) as Record<string, unknown> }
}

async function statusOf(...args: Parameters<typeof post>) {
  const { status } = await post(...args)
  return status
}

async function jsonOf(...args: Parameters<typeof post>) {
  const { json } = await post(...args)
  return json
}

function form(fields: Record<string, string | File>) {
  const data = new FormData()
  for (const [name, value] of Object.entries(fields)) {
    data.append(name, value)
  }
  return data
}

describe('@UploadedFile()', () => {
  it('is the file of a form', async () => {
    const file = new File(['hello'], 'a.txt', { type: 'text/plain' })
    expect(await post('file', form({ title: 'x', file }))).toEqual({
      status: 201,
      json: { bytes: 5, name: 'a.txt', type: 'text/plain', part: true },
    })
    expect(await readFile(join(dir, 'file'), 'utf8')).toBe('hello')
  })

  it('is the body when the client sends the file itself', async () => {
    const { json } = await post('file', 'raw!', { 'content-type': 'image/png' })
    expect(json).toEqual({ bytes: 4, name: null, type: 'image/png', part: true })
  })

  it('takes the file of a named field', async () => {
    const { json } = await post(
      'field',
      form({ other: new File(['1'], '1.txt'), doc: new File(['2'], '2.txt') }),
    )
    expect(json).toEqual({ text: '2' })
  })

  it('answers 400 without the file and 413 above maxSize', async () => {
    expect(await statusOf('field', form({ other: new File(['1'], '1.txt') }))).toBe(400)
    expect(await statusOf('small', form({ doc: new File(['2'], '2.txt') }))).toBe(201)
    const large = new File(['x'.repeat(1000)], 'l.txt')
    expect(await statusOf('small', form({ doc: large }))).toBe(413)
  })

  it('works for an in-process request', async () => {
    const res = await http.request('/file', {
      method: 'POST',
      body: form({ f: new File(['abc'], 'f') }),
    })
    expect(await res!.json()).toMatchObject({ bytes: 3, name: 'f' })
  })
})

describe('@FormParts()', () => {
  it('yields fields and files in order, within its limits', async () => {
    expect(await post('parts', form({ a: '1', b: new File(['2'], 'b') }))).toEqual({
      status: 201,
      json: { a: '1', b: '2' },
    })
    expect(await statusOf('parts', form({ a: '1', b: '2', c: '3', d: '4' }))).toBe(413)
    expect(await statusOf('parts', '{}', { 'content-type': 'application/json' })).toBe(415)
  })
})

describe('@BodyStream()', () => {
  it('streams the body, up to the limit of @BodySizeLimit', async () => {
    expect(await jsonOf('stream', 'x'.repeat(100_000))).toEqual({ bytes: 100_000 })
    expect(await jsonOf('limited', '0123456789')).toEqual({ bytes: 10 })
    expect(await statusOf('limited', '0123456789a')).toBe(413)
  })
})

describe('a guard', () => {
  it('answers before the body has arrived', async () => {
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const req = request(
        {
          port,
          method: 'POST',
          path: '/guarded',
          headers: {
            authorization: 'Bearer bad',
            'content-type': 'text/plain',
            'content-length': 1e6,
          },
        },
        (res) => {
          resolve(res.statusCode)
          req.destroy()
        },
      )
      req.on('error', reject)
      req.write('only the beginning')
    })
    expect(status).toBe(401)
    expect(calls).toBe(0)
    const ok = await post('guarded', 'all', { authorization: 'Bearer good' })
    expect(ok.json).toEqual({ text: 'all' })
  })
})
