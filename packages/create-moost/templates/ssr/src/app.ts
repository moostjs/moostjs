//=IF (ssr)
import { createSSRApp } from 'vue'
//=ELSE
import { createApp as createVueApp } from 'vue'
//=END IF
import App from './App.vue'
import { createRouter } from './router'

export function createApp() {
//=IF (ssr)
  const app = createSSRApp(App)
//=ELSE
  const app = createVueApp(App)
//=END IF
  const router = createRouter()
  app.use(router)
  return { app, router }
}
