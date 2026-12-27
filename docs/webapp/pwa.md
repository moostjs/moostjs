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
| `remove` | [takes the app off](#switch-it-off) the devices again |

## Switch it off

Do not just delete the option: the devices keep what they have, and would never see your next version. Deploy this first:

```ts
pwa: { remove: true }
```

Every device deletes the files at its next visit, and loads the open pages again from the server, without a question. It works with server rendering too. Leave it in for as long as somebody may come back with an old version.

## If it does not work

- **The browser does not offer to install.** It needs HTTPS. In Chrome, *Application*, then *Manifest* names the reason. Chrome also waits until the user has clicked once and stayed for half a minute.
- **The app does not open offline.** Look for a warning in the console. The page and all scripts and styles must load once: if one is missing, or if your server sends the visitor to a sign-in page, nothing is kept, and the version before stays.
- **The devices stay on an old version.** A CDN or proxy keeps `/sw.js`. The server sends it with `Cache-Control: no-cache`, also with a longer time for [other files](./assets) (only `cacheControl: false` turns it off): make sure that they respect it.
- **The build says that it writes `sw.js`.** You have a service worker of your own in `public`. An address can have only one, so choose one of the two.
- **A page shows the app in place of a download.** Name the address in [`online`](#addresses-that-only-the-server-knows).

## Next steps

- [Update open pages](./update-open-pages) after a deploy
- [Compression and caching](./assets) of the files
- [Production Server](./production-server)
