# File Uploads

`@UploadedFile()` reads a file while you save it, only as fast as you write it. The file is never held in memory.

```ts
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { BodyPart, Post, UploadedFile } from '@moostjs/event-http'
import { Controller } from 'moost'

const UPLOADS = './uploads'
mkdirSync(UPLOADS, { recursive: true })

@Controller('documents')
export class DocumentsController {
  @Post('')
  async upload(@UploadedFile({ maxSize: 50 * 1024 * 1024 }) file: BodyPart) {
    const id = randomUUID()
    const bytes = await file.saveTo(join(UPLOADS, id))
    return { id, bytes, name: file.filename, type: file.contentType }
  }
}
```

A client can send the file in a form, or as the body itself:

```bash
curl -F document=@invoice.pdf http://localhost:3000/documents
# 201 {"id":"70b3…","bytes":20,"name":"invoice.pdf","type":"application/pdf"}

curl --data-binary @invoice.pdf -H 'content-type: application/pdf' http://localhost:3000/documents
# 201 {"id":"5d0c…","bytes":20,"type":"application/pdf"}
```

In the browser:

```ts
export async function send(file: File) {
  const form = new FormData() // or a <form enctype="multipart/form-data">
  form.append('document', file)
  await fetch('/documents', { method: 'POST', body: form })

  await fetch('/documents', { method: 'POST', body: file }) // the file is the body
}
```

Of a form you get the first file, or the file of the field you name: `@UploadedFile('document')`. A form without it is a `400`. Other fields are not read.

[Guards](./auth) run first: a request that they refuse is answered before its file is read.

## The uploaded file

| Member of `BodyPart` | |
|---|---|
| `saveTo(path)` | writes the file and gives its size in bytes. A refused or broken upload leaves no file behind |
| `stream` | the content as a Node.js `Readable`, for example to pass it on to object storage |
| `text(maxSize?)` | the content as a string. More than `maxSize` bytes (default 1,000,000) is a `413` |
| `filename` | the name that the client sent. `undefined` for a text field and when the file is the body, `''` for a file input left empty |
| `contentType` | the type that the client declared |
| `name` | the form field, `''` when the file is the body |

::: warning
The client chooses `filename` and `contentType`. Never use `filename` as a path. If the type matters, check the content.
:::

## Several files and fields

`@FormParts()` gives the fields and files of a form one after the other, in the order in which the client sent them. Read a part before you go on to the next one: a part that you do not read is skipped.

```ts
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { BodyPart, FormParts, Post } from '@moostjs/event-http'
import { Controller } from 'moost'

@Controller('albums')
export class AlbumsController {
  @Post('')
  async create(@FormParts({ maxSize: 200 * 1024 * 1024 }) parts: AsyncIterable<BodyPart>) {
    const saved: string[] = []
    let title = ''
    for await (const part of parts) {
      if (part.filename) {
        const id = randomUUID()
        await part.saveTo(join('./uploads', id))
        saved.push(id)
      } else if (part.name === 'title') {
        title = await part.text()
      }
    }
    return { title, saved }
  }
}
```

A request that is not `multipart/form-data` gets a `415`.

## The body as a stream

`@BodyStream()` gives the body as a Node.js `Readable`, whatever its type:

```ts
import { createWriteStream } from 'node:fs'
import type { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { BodyStream, Put } from '@moostjs/event-http'
import { Controller } from 'moost'

@Controller('backups')
export class BackupsController {
  @Put('latest')
  async store(@BodyStream({ maxSize: 5e9 }) body: Readable) {
    await pipeline(body, createWriteStream('./uploads/latest.bak'))
  }
}
```

## Limits

| Option | Default | Refused with |
|---|---|---|
| `maxSize` | `maxInflated`, 10 MB | `413` when the whole body is larger |
| `maxPartSize` (`@FormParts` only) | none | `413` when one part is larger |
| `maxParts` (`@FormParts` only) | 255 | `413` when there are more parts |
| `readTimeoutMs` | `readTimeoutMs`, 10 seconds | `408` when the client sends nothing for so long |

The defaults are the [body limits](./security) of the app, the controller and the handler. A slow disk on your side does not count towards `readTimeoutMs`.

::: warning Uploads that take longer than five minutes
Node.js itself ends a request after 300 seconds, even if it arrives steadily. For very large files or slow connections, raise this limit or turn it off with `0`:

```ts
import { MoostHttp } from '@moostjs/event-http'

const http = new MoostHttp()
await http.listen(3000)
http.getHttpApp().getServer()!.requestTimeout = 0
```
:::

## Next steps

- [Body limits](./security)
- [Static files](./static): send files to the client
- [Request body in Swagger](/swagger/request-body)
