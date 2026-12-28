# Installable App (PWA)

People can install your web app on a phone or a computer, and it opens without a network. This page shows how to switch that on, what the user gets, and what still needs the server.

It is for an app [without server rendering](./vite#middleware-mode). With SSR every page comes from the server.

## Start a new project

```bash
npm create moost@latest my-shop -- --pwa
```

This makes a Vue front end with an API, placeholder icons, and a bar for a new version. For an app that you have already, go on here.

## Switch it on

Put two icons into the folder `public`, square PNG files of 192 and 512 pixels. Then add the option `pwa`:

```ts
// vite.config.ts
import { moostVite } from '@moostjs/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    vue(),
    moostVite({
      entry: '/src/main.ts',
      middleware: true,
      prefix: '/api',
      pwa: {
        name: 'My Shop',
        themeColor: '#1f6feb',
        icons: ['icons/192.png', 'icons/512.png'],
      },
    }),
  ],
})
```

Build and start it as always. The app needs no code for it, and the server no settings. If something is missing, such as an icon, the build stops and says what to do.

## What the user gets

| Situation | What happens |
|---|---|
| Chrome, Edge or Android | the browser offers to install the app |
| iPhone, iPad or Safari on a Mac | "Add to Home Screen" or "Add to Dock" makes an app with your name and icon |
| Opens the app again | it starts from the device |
| Opens it without a network | the app opens, in place of the error page of the browser |
| You deploy a new version | it is loaded in the background, and used from the next start or reload |

All files of your build are kept on the device, also those that you have put into `public`. Pictures, films and other files over 2 MB are not, and the build names them. To leave out a folder, write it into [`online`](#addresses-that-only-the-server-knows).

A kept file is loaded again with the next build only. So do not change one on the server by itself, such as a `config.json`: put such settings into a route below `prefix`.

**Your data is not kept.** Requests below `prefix` always go to the server. Without a network they fail, as they do without `pwa`, so tell the user:

```vue
<!-- src/OfflineNote.vue -->
<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

const online = ref(true)
const update = () => {
  online.value = navigator.onLine
}
onMounted(() => {
  update()
  addEventListener('online', update)
  addEventListener('offline', update)
})
onUnmounted(() => {
  removeEventListener('online', update)
  removeEventListener('offline', update)
})
</script>

<template>
  <p v-if="!online">You are offline.</p>
</template>
```

The first request of your app can fail now, as the page opens without the server. So show the note and a button "Try again" there, and not the sign-in form: without a network nobody can say whether the user is signed in.

## Try it

The app works offline in a production build only. In development nothing is kept, so you always see your last change.

1. Run `npx vite build`, then `node dist/server/server.js`, and open the app.
2. Open the developer tools of Chrome, choose *Application*, then *Service workers*, and tick *Offline*.
3. Reload the page. The app opens.

On a phone it needs HTTPS. Only `localhost` works without it.

## Addresses that only the server knows

An installed app answers every address by itself, except files and what is below `prefix`. If the browser opens another address that your server must answer, name it in `online`:

```ts
pwa: {
  name: 'My Shop',
  icons: ['icons/192.png', 'icons/512.png'],
  online: ['/invoices', '/login/callback'],
}
```

Typical cases are a download, the way back from a sign-in at another company, and a link from an e-mail that a route of your server handles. Everything below the address counts too, such as `/invoices/42.pdf`.

Two cases that are easy to miss:

- **Another app below this one,** such as `/admin/` next to an app at `/`. Without `online: ['/admin']` the first app answers for it, and the second never opens.
- **A sign-in in front of the whole server,** by a proxy or your company. The app still opens when that sign-in has ended, and the API gets the sign-in page in place of data. Name the address of the sign-in in `online`, and go there with `location.href = '/oauth/start'` when an answer of the API is no JSON, or when a request fails while `navigator.onLine` is true.

## Only for people who sign in

The first visit loads all files of the app onto the device. With public pages, that is too much for a stranger who reads one of them. With `start: 'manual'` the app decides when it begins:

```ts
pwa: {
  name: 'My Shop',
  icons: ['icons/192.png', 'icons/512.png'],
  start: 'manual',
}
```

```ts
import { startPwa } from '@moostjs/vite/client'

startPwa() // after the sign-in, for example
```

Call it at every start with a signed-in user: on a device that has the app already it does nothing.

## Tell the user about a new version

Somebody may keep the app open for days. [`watchBuild()`](./update-open-pages) tells the page about a new version, also in an installed app. It calls `onNewBuild` once the new files are on the device, so `reload()` shows them at once:

```ts
// src/entry-client.ts
import { watchBuild } from '@moostjs/vite/client'

watchBuild({
  onNewBuild(reload) {
    showBar('There is a new version', reload) // a function of yours
  },
})
```

An app that opens from the device can be one version behind, so `watchBuild()` also checks at the start. An open page goes on with the files of its own version until the reload, also after one more deployment. After a second one, a part that it has not loaded yet is gone, and [the page is loaded again](./update-open-pages).

## An install button

Chrome and Edge show their offer in a place that many people do not see. With `onInstallable()` you can show a button of your own:

```vue
<!-- src/InstallButton.vue -->
<script setup lang="ts">
import { onInstallable } from '@moostjs/vite/client'
import { onUnmounted, shallowRef } from 'vue'

const install = shallowRef<() => Promise<boolean>>()
onUnmounted(onInstallable((ask) => (install.value = ask)))

async function press() {
  const ask = install.value
  install.value = undefined // it works once
  await ask?.()
}
</script>

<template>
  <button v-if="install" @click="press">Install the app</button>
</template>
```

Safari and Firefox do not have this offer, and neither has an app that is installed already. The button does not show there.

## Notifications

A browser shows notifications through the service worker, also while the app is closed. One address can have only one worker, so give your part of it to the option `worker`. The build puts it into the same `sw.js`:

```ts
pwa: {
  name: 'My Shop',
  icons: ['icons/192.png', 'icons/512.png'],
  worker: 'src/notifications.ts',
}
```

```ts
// src/notifications.ts: runs in the service worker
/// <reference lib="webworker" />
import type { Note } from './note'

declare const self: ServiceWorkerGlobalScope

self.addEventListener('push', (event) => {
  const note: Note = event.data!.json()
  event.waitUntil(
    self.registration.showNotification(note.title, { body: note.body, data: { url: note.url } }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow(event.notification.data.url))
})
```

```ts
// src/note.ts
/** What the server sends to a device. */
export interface Note {
  title: string
  body: string
  url: string
}
```

The page asks the user, and gives the address of this device to your server:

```ts
// src/notify.ts
/** Call it from a click: only then may a browser ask. */
export async function notifyMe(key: string) {
  if ((await Notification.requestPermission()) !== 'granted') return
  const { pushManager } = await navigator.serviceWorker.ready
  const subscription = await pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  })
  await fetch('/api/push', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(subscription),
  })
}
```

`key` is the public key of your server. The package [`web-push`](https://github.com/web-push-libs/web-push) makes the pair of keys and sends the notifications. Store the subscriptions in a table of yours, with the user they belong to, and delete one when the answer to a notification is `404` or `410`.

- **Listen to `push`, `notificationclick` and the like.** `install`, `activate` and `fetch` belong to the part that keeps the app on the device.
- **It can import TypeScript and packages.** The plugins of your `vite.config.ts` do not run for it, so it cannot import a `.vue` or `.as` file.
- **Do not register `sw.js` yourself.** `navigator.serviceWorker.ready` gives you the worker. It has `update()`, too.
- **Use a cache of your own** if the part has to remember something. Names that begin with `moost-pwa:` are deleted with each new version.
- **An older version of your part can meet a newer server,** on a device that was off for weeks. So let the old fields of a notification stay as they are.
- **A mistake in your part** shows in the console of the worker. The app still opens, and gets its updates.
- **In development** the worker has your part alone, and nothing is kept on the device.
- **On an iPhone or iPad** notifications work only in an app on the home screen.
- The first line of the file adds the types of a worker. With the types of a page in the same project it needs `skipLibCheck`, as in the projects of `npm create moost`.

Your app has a `sw.js` in `public` already? Move its code into this file, without `install` and `activate`, and delete the old one. The address stays the same, so people who have notifications keep them.

## A page that is different for each user

The device keeps one page for everybody. If your server changes `index.html`, for a signed-in user for example, give the worker a neutral one. Its request has the header `Sec-Fetch-Mode: cors`, and that of a browser window has `navigate`.

## Options

| Option | Meaning |
|---|---|
| `name` | the name of the app. Required |
| `icons` | files in `public`. A PNG of 192 and one of 512 pixels are required, an SVG can be added. `{ src: 'icons/round.png', maskable: true }` is a picture that Android may cut to a circle |
| `shortName` | the text below the icon, if `name` is too long |
| `themeColor` | the colour of the title bar |
| `backgroundColor` | the colour of the first screen while the app starts |
| `online` | [more addresses](#addresses-that-only-the-server-knows) that only the server can answer |
| `manifest` | more fields of the [web app manifest](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest), such as `lang` or `shortcuts` |
| `worker` | a file with [your part of the service worker](#notifications), such as `'src/notifications.ts'` |
| `start` | `'manual'` loads nothing onto the device [before `startPwa()`](#only-for-people-who-sign-in) |
| `remove` | [takes the app off](#switch-it-off) the devices again |

## Switch it off

Do not just delete the option: the devices keep what they have, and would never see your next version. Deploy this first:

```ts
pwa: { remove: true }
```

Every device deletes the files at its next visit or the one after it, and loads the open pages again from the server, without a question. It works with server rendering too. [Notifications](#notifications) end with it: the devices lose their subscriptions. Leave it in for as long as somebody may come back with an old version.

**Do you go back to a release from before `pwa`,** because something is wrong with the new one? Then add `remove` to that old release, too. Otherwise the devices stay on the newer one.

## If it does not work

- **The browser does not offer to install.** It needs HTTPS. In Chrome, *Application*, then *Manifest* names the reason. Chrome also waits until the user has clicked once and stayed for half a minute.
- **The app does not open offline.** Look for a warning in the console. The page and all scripts and styles must load once: if one is missing, or if your server sends the visitor to a sign-in page, nothing is kept, and the version before stays.
- **The devices stay on an old version.** A CDN or proxy keeps `/sw.js`. The server sends it with `Cache-Control: no-cache`, also with a longer time for [other files](./assets) (only `cacheControl: false` turns it off): make sure that they respect it.
- **The build says that it writes `sw.js`.** You have a service worker of your own in `public`. An address can have only one: give yours to the option [`worker`](#notifications).
- **A page shows the app in place of a download.** Name the address in [`online`](#addresses-that-only-the-server-knows).

## Next steps

- [Update open pages](./update-open-pages) after a deploy
- [Compression and caching](./assets) of the files
- [Production Server](./production-server)
