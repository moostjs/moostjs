# Vite Plugin Options

All options of `moostVite()`, `createSSRServer()`, `watchBuild()`, `checkBuild()` and `onInstallable()`.

```ts
import { moostVite } from '@moostjs/vite'
import { createSSRServer } from '@moostjs/vite/server'
import { checkBuild, onInstallable, watchBuild } from '@moostjs/vite/client'
```

## `moostVite()`

### Always

| Option | Default | Meaning |
|---|---|---|
| `entry` | required | the file that starts your Moost app |
| `middleware` | `false` | `false`: [backend only](./vite#backend-only), Moost answers every request. `true`: [next to a front end](./vite#middleware-mode) |
| `sourcemap` | `true` | write source maps for the server code |
| `ssrFetch` | `true` | `fetch('/…')` in server code [calls your routes](./ssr-data#which-calls-stay-inside-the-server) directly. In a backend-only app this works in development only: for the build, call [`enableLocalFetch(http)`](./ssr-data#without-the-plugin) in your `main.ts` |
| `onEject` | none | `(instance, dependency) => boolean`. Return `false` to [keep an instance](./hot-reload#a-singleton-that-survives) in a reload. `dependency` is the class from its constructor, or the key of `@Inject()`. Development only |
| `ssrExternalCheck` | `true` | warn about [split packages](./bundling#the-warning). `{ packages: (string \| RegExp)[] }` watches more of them, `false` turns it off. In development it works in both modes; in the build only with `middleware: true` |

### Backend only

With `middleware: true` these have no effect: use the settings of Vite.

| Option | Default | Meaning |
|---|---|---|
| `port` | `3000` | port of the dev server. `server.port` in the Vite config wins |
| `host` | `'localhost'` | address of the dev server. `server.host` wins |
| `outDir` | `'dist'` | folder of the build. `build.outDir` wins |
| `format` | `'esm'` | `'esm'` or `'cjs'`. For `'cjs'`, your `package.json` must not have `"type": "module"`, and `main.ts` cannot use `await` outside of a function |
| `externals` | `true` | leave Node.js modules and the packages in `dependencies` out of the build. An object chooses: `{ node, workspace }`, both `false` by default; `workspace` stands for packages with `workspace:` as their version. Packages in `ssr.noExternal` are bundled all the same, see [One file](./bundling#one-file) |

### Next to a front end

These need `middleware: true`.

| Option | Default | Meaning |
|---|---|---|
| `prefix` | none | `string \| string[]`: [the addresses of the API](./vite#prefix) |
| `prefixFallthrough` | `false` | send a page, not a `404`, for an unknown address under the prefix |
| `headers` | none | `Record<string, string>`: [headers for every response](./production-server#response-headers) |
| `serverEntry` | none | [your own server file](./production-server#custom-server-entry) for the build |
| `precompress` | `true` | write compressed copies of the files. `false`, or [an object](#precompress) |
| `cacheControl` | `true` | send `Cache-Control` for files and pages. `false`, or [an object](#cachecontrol) |
| `pwa` | none | an [app that people can install](./pwa) and that opens without a network. An object: [its options](./pwa#options) |
| `preload` | none | `string[]`: files that a small start script loads with `import()`, to [load them earlier](./assets#load-the-app-earlier). Not with `ssrEntry` |
| `ssrExternal` | none | `string[]`: packages to [keep out](./bundling#keep-a-package-out) of `dist/server`, added to `ssr.external` |
| `ssrEntry` | none | the file with [`render`](./ssr-render). Without it, pages are not rendered on the server |
| `ssrFetchForwarding` | `true` | `fetch` calls during rendering act [for the visitor](./ssr-data#the-signed-in-user) |
| `ssrOutlet` | `'<!--ssr-outlet-->'` | the mark in `index.html` for the rendered page |
| `ssrState` | `'<!--ssr-state-->'` | the mark for the data |
| `ssrHead` | `'<!--ssr-head-->'` | the mark for tags in the `<head>` |

### `precompress`

| Field | Default | Meaning |
|---|---|---|
| `brotli` | `true` | write `.br` copies |
| `gzip` | `true` | write `.gz` copies |
| `threshold` | `1024` | leave out files with fewer bytes |
| `include` | [text formats](./assets#compression) | a `RegExp` for the path of the file inside `dist/client` |

### `cacheControl`

Each value is a complete header value, or `false` to send none.

| Field | Default | Meaning |
|---|---|---|
| `assets` | `'public, max-age=31536000, immutable'` | files with a hash in the name |
| `files` | `'no-cache'` | all other files. `moost-build.json` always gets `no-store` |
| `html` | `'no-cache'` | pages |
| `assetsDir` | `build.assetsDir` (`'assets'`) | the folder of the files with a hash. With `''`, all files count as `files` |

## `createSSRServer()`

`createSSRServer(options?)` is for a [server file of your own](./production-server#custom-server-entry). What you leave out comes from the plugin options.

| Option | Works in | Meaning |
|---|---|---|
| `prefix`, `prefixFallthrough`, `headers`, `ssrOutlet`, `ssrState`, `ssrHead`, `ssrFetchForwarding` | both | as in the plugin |
| `port` | production | default: the variable `PORT`, then `3000` |
| `host` | production | default: the variable `HOST`, then all network interfaces |
| `clientDir` | production | the folder with the files for the browser. Default: `dist/client`, next to the server |
| `precompressed` | production | send the compressed copies. `true`, `false` or `{ brotli, gzip }` |
| `cacheControl` | production | as in the plugin. An object is added to the setting of the plugin |
| `entry` | production | another way to load the Moost app: a path, or a function that imports it |
| `ssrEntry` | development | another file with `render`. The build always uses the one of the plugin |

An option that does not work in the current mode is ignored; for `entry`, `ssrEntry`, `port` and `host` you see a warning.

The result has two methods:

| Method | Meaning |
|---|---|
| `use((req, res, next) => …)` | adds [middleware](./production-server#middleware) |
| `listen(port?, host?)` | starts the server and gives you a promise of the Node.js `Server`. The arguments win over the options |

## `watchBuild()`

`watchBuild(options)` tells a page about [a new release](./update-open-pages). It returns a function that stops it.

| Option | Default | Meaning |
|---|---|---|
| `onNewBuild` | required | `(reload, { current, latest }) => void`, called once per new build. `reload()` returns `false` if it did not reload |
| `interval` | `60000` | the shortest time between two checks, in milliseconds |
| `reloadOnPreloadError` | `true` | reload when the file of a lazy route cannot be loaded, once the server answers |

`checkBuild()` takes no options and gives a promise of `{ current, latest }`, or of `null`.

`onInstallable(callback)` is for an [install button](./pwa#an-install-button) in an installable app.

## Types

| Import from | Types |
|---|---|
| `@moostjs/vite` | `TMoostViteDevOptions`, `TPwaOptions`, `TPwaIcon`, `TPrecompressOptions`, `TCacheControlOptions`, `TEjectDependency`, `TSSRRender`, `TSSRRenderContext`, `TSSRRenderResult` |
| `@moostjs/vite/server` | `TSSRServerOptions`, `TSSRServer`, `TPrecompressedOptions`, `TCacheControlOptions`, `TSSRRender`, `TSSRRenderContext`, `TSSRRenderResult` |
| `@moostjs/vite/client` | `TWatchBuildOptions`, `TNewBuildInfo` |
