import { createApp } from './app'
//=IF (pwa)
import { showNewVersion } from './new-version'
//=END IF

const { app, router } = createApp()
router.isReady().then(() => app.mount('#app'))
//=IF (pwa)
showNewVersion()
//=END IF
