# Bundling

When an API and a front end are [built together](./vite#middleware-mode), the build puts your code **and all packages** into `dist/server`. The result runs without `node_modules`. Leave it like that if you can.

You need this page if:

- a package cannot be bundled, because it loads a compiled file (a `.node` file). Database drivers often do;
- you want a smaller `dist/server`;
- the build or the dev server printed a [warning about split packages](#the-warning).

A [backend-only](./vite#backend-only) build is different: it leaves all packages in `node_modules`, and nothing on this page applies to it. The one exception is at [the end](#one-file).

## Keep a package out

```ts
// vite.config.ts
export default defineConfig({
  ssr: {
    external: ['better-sqlite3', 'vue', 'vue-router', '@vue/server-renderer'],
  },
  // … plugins
})
```

These packages are now loaded from `node_modules` when the server runs. So:

- List them in the `dependencies` of your own `package.json`, and ship `node_modules` together with `dist`.
- Good candidates are drivers with compiled files, and big libraries that stand alone. Vue is the biggest part of most servers: without it, `dist/server` of a new project shrinks from about 4.9 MB to 1.4 MB, source maps included.
- Keep packages of your own workspace inside.
- `ssrExternal` in the options of `moostVite()` does the same, and both lists are added up.

## The rule: never split a family {#the-rule}

Some packages keep something in memory that others look up: the current request, the list of your classes, or the classes themselves. If such a package is in `dist/server` **and** is loaded from `node_modules` too, there are two copies. One copy stores the request, the other one looks for it and finds nothing.

These packages are: `moost`, `@moostjs/*`, `wooks`, `@wooksjs/*`, `@prostojs/infact`, `@prostojs/mate` and `@atscript/*`.

::: warning The rule
Such a package, and **everything that depends on it**, is either completely inside `dist/server` or completely outside.
:::

To find out whether a library belongs to a family, ask your package manager who uses it: `npm ls @wooksjs/event-http`, or `pnpm why @wooksjs/event-http`. If your library is in the answer, the rule applies to it.

| Your config | Result |
|---|---|
| no `ssr` block, as in new projects | everything inside: good |
| `ssr.external` with drivers and libraries that stand alone | good |
| `ssr.external` with a library that uses `@wooksjs/*` or `moost` | **split** |
| `ssr.external` with `@atscript/db-mysql`, while `@atscript/db` stays inside | **split** |
| `ssr.external` with a whole family and everything that depends on it | good. Every package that `dist/server` imports must be in your own `dependencies`, and there must be only one version of each |

If the whole `wooks` family is outside and you use [workflows](/wf/), add `@wooksjs/event-wf` to your `dependencies` too, in the version that `@moostjs/event-wf` uses.

## What a split looks like

It shows up in production only; `npm run dev` is fine.

- `Key "http.req" is not set`, or `Cannot read properties of undefined (reading 'headers')`, when a library reads the request, with `useHeaders()` for example. At the start, Wooks may print a [warning with both paths](https://wooks.moost.org/wooks/one-runtime#a-second-copy).
- A database view is empty, without any error: the database adapter did not recognize the class of the view, and made an empty table in its place.

Your code is not the reason. Fix the config.

## The warning

The build looks for splits and names them:

```text
[moost-vite] These externalized packages depend on packages that are bundled into dist/server, so Node will load a second copy of them from node_modules:
  - some-auth-lib depends on @wooksjs/event-http (bundled)
```

Take the named package out of `ssr.external`, or put the whole family there.

If a package of your own keeps something in memory, let the check watch it too. An exact name, a scope with a `/` at the end, and a `RegExp` are possible:

```ts
moostVite({
  entry: '/src/main.ts',
  middleware: true,
  ssrExternalCheck: { packages: ['some-registry', '@acme/', /^my-lib-/] },
})
```

`ssrExternalCheck: false` turns the check off.

Tests that run your source code cannot find a split. Before a big change goes live, start the built server, and call one route that reads a header and one that uses each database.

## `ssr.noExternal`

By default you list what stays out. With a list in `ssr.noExternal`, it is the other way round: **everything that you do not list stays out**. The plugin still keeps `moost`, `@moostjs/*`, `wooks` and `@wooksjs/*` inside, but not the libraries that use them. You have to list those, or you get a split. Prefer `ssr.external`.

If you put one of these packages into `ssr.external` yourself, the plugin assumes that you want the whole family outside, and does not touch your lists.

## In development

The dev server does not bundle. Node.js loads the packages from `node_modules`, once each, and you need no settings. Two things can still create a second copy, and then the dev server prints a similar warning when it starts:

- **`moost` or `@wooksjs/*` in `ssr.noExternal`.** If you need such a list for the build, set it only there, with `command === 'build'`.
- **A linked package of your workspace** (`workspace:*` or `link:`) that an installed package uses too. Put it into `ssr.external`.

A typical error in this case is `Class is not Injectable`.

## One file for a backend {#one-file}

A backend-only build normally needs `node_modules`. To get one file with everything in it, set `ssr.noExternal`:

```ts
// vite.config.ts
import { moostVite } from '@moostjs/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  ssr: { noExternal: true },
  plugins: [moostVite({ entry: '/src/main.ts' })],
})
```

`dist/main.js` then runs alone, next to a `package.json` with `"type": "module"`. Packages with compiled files do not work this way.

A list, such as `noExternal: [/^@acme\//]`, bundles only these packages. You need that for a package that brings files which Node.js cannot load, for example `.as` models.

## Next steps

- [Production Server](./production-server)
- [Vite plugin options](./vite-options)
