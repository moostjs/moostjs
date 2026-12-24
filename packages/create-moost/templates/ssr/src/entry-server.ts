import { renderToString } from 'vue/server-renderer'
import { createApp } from './app'

export async function render(url: string) {
  const { app, router } = createApp()
  // Vue only logs an error of a component: fail the render instead, the visitor then gets a 500
  const errors: unknown[] = []
  app.config.errorHandler = (error) => errors.push(error)

  await router.push(url)
  await router.isReady()

  const ctx: Record<string, any> = {}
  const html = await renderToString(app, ctx)
  if (errors.length > 0) throw errors[0]

  const state = JSON.stringify(ctx.state || {})
  // modules: the production server links the CSS/JS chunks of lazy components before </head>
  return { html, state, modules: ctx.modules }
}
