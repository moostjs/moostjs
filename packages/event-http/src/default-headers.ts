import type { EventContext } from '@wooksjs/event-core'
import { useResponse } from '@wooksjs/event-http'
import { globalKey } from 'moost'

type THeaders = Readonly<Record<string, string | string[] | undefined>>

/** The app's `defaultHeaders` (lower-case names) that no decorator has replaced in this event. */
export const defaultHeadersKey = globalKey<THeaders>('moost-http.defaultHeaders')

/**
 * Sets a header unless the app has set it: the value is missing, or still the one of
 * `defaultHeaders`. The values are compared, so the app setting the default's own text is not seen.
 */
export function setUnlessSet(ctx: EventContext, name: string, value: string): void {
  const response = useResponse(ctx)
  const present = response.getHeader(name)
  const defaults = ctx.hasOwn(defaultHeadersKey) ? ctx.getOwn(defaultHeadersKey) : undefined
  const key = name.toLowerCase()
  if (present && present !== defaults?.[key]) {
    return
  }
  response.setHeader(name, value)
  if (defaults?.[key]) {
    // set now, even to the default's value: the decorator of the controller must not replace it
    ctx.setOwn(defaultHeadersKey, { ...defaults, [key]: undefined })
  }
}
