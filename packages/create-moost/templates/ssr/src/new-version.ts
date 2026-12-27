import { watchBuild } from '@moostjs/vite/client'

/** A bar at the bottom of the page once the server has a new version of the app. */
export function showNewVersion() {
  watchBuild({
    onNewBuild: (reload) => {
      document.querySelector('#new-version')?.remove()
      const bar = document.createElement('button')
      bar.id = 'new-version'
      bar.textContent = 'There is a new version. Reload'
      bar.style.cssText =
        'position: fixed; inset: auto 1rem 1rem; padding: 0.75rem; border: 0; border-radius: 8px; ' +
        'font: 1rem system-ui, sans-serif; color: #fff; background: #577fe6; cursor: pointer;'
      bar.addEventListener('click', reload)
      document.body.append(bar)
    },
  })
}
