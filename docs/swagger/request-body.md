# Request Body

The type of the `@Body()` argument becomes the request body in the document. It needs a [type with a schema](/swagger/schemas).

```ts
import { Body, Post } from '@moostjs/event-http'
import { Controller } from 'moost'
import { CreateOrder } from './order.as'

@Controller('orders')
export class OrdersController {
  @Post('')
  create(@Body() order: CreateOrder) {
    return { id: 2, product: order.product }
  }
}
```

- Objects and lists are documented as `application/json`; a `string`, `number` or `boolean` as `text/plain`.
- The body is required, unless the argument has `@Optional()` from `moost`. The `?` of TypeScript has no effect.
- If the body is missing in the document, the type has no schema: it is an interface, a class without `toJsonSchema()`, or an Atscript type [without the option `jsonSchema`](/swagger/schemas#use-atscript-types).

## Describe the body yourself

Use `@SwaggerRequestBody()` for another content type, or if the argument has no usable type:

```ts
import { Body, Post, RawBody } from '@moostjs/event-http'
import { SwaggerRequestBody } from '@moostjs/swagger'
import { Controller } from 'moost'
import { CreateOrder } from './order.as'

@Controller('orders')
export class OrderImportController {
  @SwaggerRequestBody(CreateOrder)
  @Post('one')
  one(@Body() body: unknown) {
    return body
  }

  @SwaggerRequestBody({ contentType: 'application/json', response: [CreateOrder] })
  @SwaggerRequestBody({ contentType: 'text/csv', response: { type: 'string' } })
  @Post('many')
  many(@RawBody() body: Buffer) {
    return { bytes: body.length }
  }
}
```

- With only a type, the content type is `application/json`.
- In the long form the type is in the field `response`, the same as in `@SwaggerResponse()`.
- Use the decorator several times for several content types.
- The decorator only describes. It does not check the body and does not make your server understand another format. See [Request data](/webapp/request#body).

## File uploads

The [upload decorators](/webapp/uploads) describe themselves:

| Argument | In the document |
|---|---|
| `@UploadedFile()` | `multipart/form-data` with a file in the field `file`, or the file alone as `application/octet-stream` |
| `@UploadedFile('document')` | the same with the field `document` |
| `@BodyStream()` | `application/octet-stream` |
| `@FormParts()` | `multipart/form-data` without any fields |

Swagger does not know which fields you read with `@FormParts()`. Name them:

```ts
import type { BodyPart } from '@moostjs/event-http'
import { FormParts, Post } from '@moostjs/event-http'
import { SwaggerRequestBody } from '@moostjs/swagger'
import { Controller } from 'moost'

@Controller('documents')
export class DocumentsController {
  @SwaggerRequestBody({
    contentType: 'multipart/form-data',
    response: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        title: { type: 'string' },
      },
    },
  })
  @Post('')
  async upload(@FormParts() parts: AsyncIterable<BodyPart>) {
    const names: (string | undefined)[] = []
    for await (const part of parts) names.push(part.name)
    return names
  }
}
```

## Next steps

- [Schemas](/swagger/schemas): how a type becomes a schema
- [Validation](/validation/): check the body with the same type
