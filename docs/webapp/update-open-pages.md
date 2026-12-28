# Update Open Pages

After a deploy, somebody still has the old release open in a tab. This page shows how your app notices that and reloads itself.

You need this if people keep your app open for a long time. Without it, two things happen: they work with old code for days, and at some point a click fails, because the page that it opens is a file of the old release, which your server no longer has.

It works with the [production server](./production-server) of the Vite plugin, with server rendering and without.

## Reload on the next page change

```ts
// src/entry-client.ts
import { watchBuild } from '@moostjs/vite/client'
import { createApp } from './app'

const { app, router } = createApp()
router.isReady().then(() => app.mount('#app'))

let reloadPage: (() => boolean) | undefined

watchBuild({
  onNewBuild(reload) {
    reloadPage = reload
  },
})

router.afterEach(() => {
  reloadPage?.()
})
```

`vite build` gives every build an id and writes it into the page and into a small file, `/moost-build.json`. `watchBuild()` compares the two and calls `onNewBuild` when the server has another build. Here the app then waits for the next page change, because nobody loses anything at that moment. The visitor lands on the page that they asked for, in the new release.

To switch at once, call `reload()` inside `onNewBuild`. Do that only when nothing on the page can be lost, such as a half-filled form, a save that is still running, or the way back from a sign-in at another company.

## When it checks

- When the tab becomes visible again, when the browser brings the page back from its memory, and when the device is online again.
- At most once a minute, and not in the first minute. Change it with `interval`, in milliseconds.
- A check gives up after 10 seconds, and one that fails is ignored. After a network error it tries once more, 5 seconds later.
- `onNewBuild` is called once per new build. Its second argument has both ids: `{ current, latest }`.

It never throws, and it does nothing where there is no build id: in development and on the server. It returns a function that stops the watching.

## When a page of the app cannot be loaded

The code of a lazy route is a file of its own, loaded on the first visit. This can fail for two reasons: a deploy removed the file, or the connection was lost for a moment. In the second case the browser remembers the failure and never asks for the file again, even when the connection is back.

`watchBuild()` handles both: when such a file cannot be loaded and the server answers, it reloads the tab. The visitor stays at the address where they were and has to click again. While the server does not answer, nothing is reloaded, so the open page stays usable. The next click tries again.

The failed `import()` is an error in your app too, so your router reports it as usual. That is the place to show a message such as "No connection, try again".

To handle this yourself, set `reloadOnPreloadError: false` and listen to [`vite:preloadError`](https://vite.dev/guide/build#load-error-handling).

A tab reloads at most once a minute. Within that minute, `reload()` does nothing and returns `false`, so a broken release cannot make the page reload forever. It also returns `false` if the browser does not allow `sessionStorage`.

## A button that checks now

```vue
<script setup lang="ts">
import { checkBuild } from '@moostjs/vite/client'
import { ref } from 'vue'

const message = ref('')

async function checkForUpdates() {
  const build = await checkBuild()
  if (!build) {
    message.value = 'Could not check for updates'
  } else if (build.latest === build.current) {
    message.value = 'The app is up to date'
  } else {
    location.reload()
  }
}
</script>

<template>
  <button @click="checkForUpdates">Check for updates</button>
  <p>{{ message }}</p>
</template>
```

`checkBuild()` asks the server at once. It gives `null` if there is no build id, as in development, or if the request failed. It never throws and does not call `onNewBuild`.

## If it does not notice a new release

- **A CDN or proxy keeps `/moost-build.json`.** The server sends it with `Cache-Control: no-store`. Make sure that they respect it. With [`cacheControl: false`](./assets#caching) the header is missing, so exclude the file there yourself.
- **Only files in `public/` changed.** They are not part of the id. The same sources always give the same id, so deploying an unchanged build reloads nobody.
- **A route of yours answers `/moost-build.json`.** That can happen with a `*` route and no [`prefix`](./vite#prefix).
- **The app is not at the root of the domain.** The file is under the `base` of your Vite config: `/app/moost-build.json` for `base: '/app/'`. If `base` is the address of a CDN, the page asks its own domain for `/moost-build.json`.

## Next steps

- [Installable App](./pwa): `watchBuild()` works there too
- [Compression and caching](./assets)
- [Options of `watchBuild`](./vite-options#watchbuild)
