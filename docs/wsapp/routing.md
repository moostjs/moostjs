# Routing

A message is handled by the handler whose **event** and **path** both fit. The event is like the method of an HTTP request, the path like its address.

A client sends this:

```json
{ "event": "say", "path": "/chat/general", "data": { "text": "Hello" } }
```

This handler gets it:

```ts
@Controller('chat')
export class ChatController {
  @Message('say', ':room') // event "say", path "/chat/<room>"
  say(@Param('room') room: string, @MessageData() data: { text: string }) {}
}
```

`Param` and `Controller` come from `moost`, `Message` and `MessageData` from `@moostjs/event-ws`.

## Events

One path can have a handler for each event:

```ts
@Controller('chat')
export class ChatController {
  @Message('join', ':room')
  join() {}

  @Message('leave', ':room')
  leave() {}

  @Message('say', ':room')
  say() {}
}
```

You choose the names. An event must fit exactly: there are no patterns for events.

## Paths

The prefix of the controller comes first, also that of a controller around it:

```ts
@Controller('board')
export class BoardController {
  @Message('move', ':id') // /games/board/:id
  move(@Param('id') id: string) {}
}

@Controller('games')
@ImportController(() => BoardController)
export class GamesController {}
```

Without a path, the name of the method is the path:

```ts
@Controller('chat')
export class ChatController {
  @Message('query')
  status() {} // /chat/status
}
```

For an empty path, write `''`: `@Message('query', '')` is `/chat`.

## Parameters

```ts
@Message('direct', ':from/:to')
direct(@Param('from') from: string, @Param('to') to: string) {}
```

`@Params()` gives all of them as one object: `{ from: 'ann', to: 'bob' }`. A parameter is always a string.

`*` stands for any rest of a path, also with slashes in it:

```ts
@Message('log', 'logs/*')
log(@Param('*') rest: string) {} // /chat/logs/user/login → "user/login"
```

The patterns are those of HTTP routes. See [Routing](/webapp/routing).

## When nothing fits

- **The client waits for a reply** (`call()`): it gets the error `404 Not found`.
- **The client does not wait** (`send()`): the message is dropped, without a reply and without a log entry. If a message seems to vanish, check the event, the prefix and the leading `/` of the path.

Clients must send the whole path: `/chat/general`, not `chat/general` or `general`.

A client reaches only handlers with `@Message`. HTTP routes, commands and workflows of the same app answer a WebSocket message with 404.

## Two handlers for one message

If two handlers have the same event and path, they are a chain: when the first one fails, the second one runs and answers.

::: warning A guard on the first handler is not enough
If a guard refuses the first handler, the second one still runs. Put the guard on both, or have only one handler.
:::

## Next

- [Message data](./request): read the payload and the connection.
- [Errors](./errors): the replies for a failed message.
