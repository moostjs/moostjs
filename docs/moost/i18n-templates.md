# Templates and Tenants

This page is for two special cases of [translation](/moost/i18n): a client that needs the messages before an error happens, and wording that differs from customer to customer.

## Give the messages to a client

A client that checks a form by itself needs the texts in the language of the user. Register your messages once, with the English text for each code:

```ts
// main.ts
import { Get, MoostHttp } from '@moostjs/event-http'
import { Controller, Moost, registerMessages, setTranslator, useTranslation } from 'moost'

registerMessages({
  NAME_TAKEN: 'The name {name} is taken',
  TOO_MANY_ITEMS: 'At most {max} items',
})

setTranslator({
  en: {},
  de: { NAME_TAKEN: 'Der Name {name} ist vergeben' },
})

@Controller('texts')
class TextsController {
  @Get('')
  all() {
    return useTranslation()?.messages() ?? {}
  }
}

const app = new Moost()
const http = app.adapter(new MoostHttp())
app.registerControllers(TextsController)
await app.init()
http.listen(3000)
```

With `Accept-Language: de`, `GET /texts` answers `{"NAME_TAKEN":"Der Name {name} ist vergeben"}`. The placeholders stay, and the client fills them in.

- `messages()` contains only the codes whose text differs from the English one. The client must have the English texts itself.
- `useTranslation()` is `undefined` without `setTranslator()`, or if the event has no language.
- A registered code needs no fallback in your code: `useTranslate()('NAME_TAKEN', { name })` uses the English text if there is no translation.
- Libraries can register their messages in the same way, as [Atscript UI](https://ui.atscript.dev/guide/i18n-server#give-the-server-its-translations) does for its forms and tables. Codes are shared by the whole process, so choose names that nobody else uses.

::: warning Only plain placeholders
Moost gets the templates by asking your translator with `{max}` as the value of `max`. So a text for a registered code cannot choose a plural form or format a number. Write only simple placeholders: `{max}` in a map, <code v-pre>{{max}}</code> in i18next.
:::

## Per-tenant wording

The option `scope` names the wording to use for the current request. Your translator receives the name:

```ts
import { formatMessage, setTranslator, type TTranslations } from 'moost'
import { useTenant } from './tenant'

const shared: TTranslations = { en: {}, de: { ORDER: 'Bestellung' } }
const special: Record<string, TTranslations> = { acme: { de: { ORDER: 'Auftrag' } } }

setTranslator(
  (id, params, { locale, scope }) => {
    if (!locale) return undefined
    const text = (scope && special[scope]?.[locale]?.[id]) || shared[locale]?.[id]
    return text ? formatMessage(text, params) : undefined
  },
  { locales: ['en', 'de'], scope: () => useTenant() },
)
```

`useTenant()` stands for your own function that knows the tenant of the logged-in user, or returns `undefined`. Then the shared wording is used.

- **Take the scope from the login, never straight from a header or the query.** Moost keeps the texts of the first 32 scopes in memory. Somebody who sends invented names could use them up. More scopes still work, but their texts are made again for each request.
- **Same input, same text.** For the same id, values, language and scope, the function must always return the same text, because the result is kept.
- **Keep `scope` fast.** It is called often. Read a value that the request has already loaded.
- A string or a number is a scope. Anything else means the shared wording. If the function throws, the shared wording is used, and the error is logged once.

The 32 places are given out again after each `setTranslator()`, and after a `registerMessages()` that changes a text.

## Keep translated results

If you build something expensive from a translation, keep it, and build it again only when the texts change. `useTranslation()` gives you two values for this:

```ts
import { type TTranslation, useTranslation } from 'moost'

const kept = new Map<string, { key: string; menu: string[] }>()

function buildMenu({ t }: TTranslation) {
  return [t('Orders'), t('Customers')]
}

export function useMenu() {
  const translation = useTranslation()
  if (!translation) return ['Orders', 'Customers']
  const { key, partition } = translation
  if (!key) return buildMenu(translation)

  const hit = kept.get(partition)
  if (hit?.key === key) return hit.menu
  const menu = buildMenu(translation)
  kept.set(partition, { key, menu })
  return menu
}
```

| Field | Meaning |
|---|---|
| `partition` | the language, and the scope if there is one: use it as the key of your map |
| `key` | changes when the texts change. It is `undefined` for a language that is not in your list and for scopes beyond the first 32: do not keep the result then |
| `locale` | the language |
| `t` | translates like `useTranslate()` |
| `messages()` | the [templates](#give-the-messages-to-a-client), kept by Moost in the same way |

If the scopes change when you call `setTranslator()` again, clear the map too.

## Next steps

- [Locale and translation](/moost/i18n)
- [Validation](/validation/): messages with codes
