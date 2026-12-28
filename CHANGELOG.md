## [0.7.47](https://github.com/moostjs/moostjs/compare/v0.7.46...v0.7.47) (2026-12-28)


### Bug Fixes

* **moost:** the headline of an error is its first reason in the language of the request ([fa94c66](https://github.com/moostjs/moostjs/commit/fa94c669dd8ddc9662cf300a278f8cf80e16d5d2))


### Features

* **vite:** option preload links the app of a small start script ([4cf504c](https://github.com/moostjs/moostjs/commit/4cf504c7eb1acebc8d590ebb5f8282d7de4e9fdb))



## [0.7.46](https://github.com/moostjs/moostjs/compare/v0.7.45...v0.7.46) (2026-12-28)


### Features

* **vite:** pwa takes the app's part of the service worker, and starts by hand ([58c6c49](https://github.com/moostjs/moostjs/commit/58c6c4941d076fd2ee0b918762b0fa7eb483d759))



## [0.7.45](https://github.com/moostjs/moostjs/compare/v0.7.44...v0.7.45) (2026-12-27)


### Bug Fixes

* **vite:** an installed app never keeps the page of another build, nor data below the prefix ([8d0eb49](https://github.com/moostjs/moostjs/commit/8d0eb49d030c7422c0f551b790a1c26c9094409a))
* **vite:** pwa below a base with other letters ([bd4e613](https://github.com/moostjs/moostjs/commit/bd4e6133dc1e8f524c88ff1db0742ddf84695567))


### Features

* **vite:** an app that can be installed and opens without a network ([5b725d0](https://github.com/moostjs/moostjs/commit/5b725d00f1650788e2a0507cf760a2336c502ebf))


### Performance Improvements

* **vite:** a build skips the transform of the dev server ([ea0de9c](https://github.com/moostjs/moostjs/commit/ea0de9c0ead7054a4c353be0729a5329edcacc53))



## [0.7.44](https://github.com/moostjs/moostjs/compare/v0.7.43...v0.7.44) (2026-12-27)


### Bug Fixes

* **event-mcp:** older clients take a tuple in the schema of a tool ([6f82577](https://github.com/moostjs/moostjs/commit/6f82577b22ab74701ef53909bb5168a2fc32ddd5))



## [0.7.43](https://github.com/moostjs/moostjs/compare/v0.7.42...v0.7.43) (2026-12-27)


### Bug Fixes

* **event-mcp:** a tuple in the schema of a tool is written as JSON Schema 2020-12 ([8fd90ad](https://github.com/moostjs/moostjs/commit/8fd90adb8fc8bc98aef62bdde2f2e23e650e6a21))


### Features

* **event-mcp:** openWorld for all tools, logError in the docs ([57e9149](https://github.com/moostjs/moostjs/commit/57e9149928ae326a1052cb8390069f280a31dd75))



## [0.7.42](https://github.com/moostjs/moostjs/compare/v0.7.41...v0.7.42) (2026-12-27)


### Features

* **event-mcp:** @Mcp() makes the route in place of the option path, @McpPrompt() for prompts ([35050d9](https://github.com/moostjs/moostjs/commit/35050d9ed7b78b1c674225b968e1d633d70476f8))



## [0.7.41](https://github.com/moostjs/moostjs/compare/v0.7.40...v0.7.41) (2026-12-26)


### Bug Fixes

* **event-http:** @Authenticate() takes a class guard with one declared transport ([0ea93eb](https://github.com/moostjs/moostjs/commit/0ea93eb8a1f9c854843af6503be085ee06261fe8))



## [0.7.40](https://github.com/moostjs/moostjs/compare/v0.7.39...v0.7.40) (2026-12-26)



## [0.7.39](https://github.com/moostjs/moostjs/compare/v0.7.38...v0.7.39) (2026-12-26)


### Bug Fixes

* **vite:** the production server finds a server entry with another ending than .ts ([91da4b9](https://github.com/moostjs/moostjs/commit/91da4b9ff819acce3bd33e8de7c9a98e320ee2ac))


### Features

* **event-mcp:** the error for a result that does not fit its model has a name ([081d8e1](https://github.com/moostjs/moostjs/commit/081d8e1a10766c5ce33943f02866147a76af4181))



## [0.7.38](https://github.com/moostjs/moostjs/compare/v0.7.37...v0.7.38) (2026-12-26)


### Bug Fixes

* **event-mcp:** no data and no file paths in messages, visible must be a function ([1556659](https://github.com/moostjs/moostjs/commit/1556659e4d97756027a081e82c62b1820d65c991))
* **otel:** an event inside of a request keeps the route of the request in its metrics ([e1e9ac3](https://github.com/moostjs/moostjs/commit/e1e9ac3fb41046b07f296b710f3dee5409fdc13a))


### Features

* **event-mcp:** methods of controllers as tools for AI assistants ([ecc445c](https://github.com/moostjs/moostjs/commit/ecc445c8188a526449d5413a22c7e5f5cee66089))



## [0.7.37](https://github.com/moostjs/moostjs/compare/v0.7.36...v0.7.37) (2026-12-25)


### Bug Fixes

* **event-http:** @SetHeader wins over defaultHeaders, not over what the app has set ([f3d51be](https://github.com/moostjs/moostjs/commit/f3d51be0e0325b9427ae1901f6e7e94e4e6e876c))
* **moost:** a decorated override keeps the parameters and types of its base, so pipes still validate them ([84b738a](https://github.com/moostjs/moostjs/commit/84b738ac4740acf265516c2ab68b9795a0db7aac))



## [0.7.36](https://github.com/moostjs/moostjs/compare/v0.7.35...v0.7.36) (2026-12-25)


### Features

* **moost:** validated in the metadata of a parameter: its decorator has checked the value ([d934d24](https://github.com/moostjs/moostjs/commit/d934d243ca481bd8dfacdd561d3f29a385476633))



## [0.7.35](https://github.com/moostjs/moostjs/compare/v0.7.34...v0.7.35) (2026-12-25)


### Bug Fixes

* **vite:** stop() during the refetch also stops the reload; skill: the token cookie and a start ([802e3f0](https://github.com/moostjs/moostjs/commit/802e3f0182fcb4bbc7cfb51dcf8158b7e05644a0))
* **vite:** the backend build bundles the packages named in ssr.noExternal ([e80c89a](https://github.com/moostjs/moostjs/commit/e80c89aae08dc5ba4268893b94b80e91855a8120))
* **vite:** watchBuild recovers a lazy route that failed while the server was away ([afa937b](https://github.com/moostjs/moostjs/commit/afa937bb0e9d9c2e999bdf1402b3bf11ef4a1c7a))



## [0.7.34](https://github.com/moostjs/moostjs/compare/v0.7.33...v0.7.34) (2026-12-24)


### Bug Fixes

* wooks 0.8.27; docs say how to compare a workflow id ([957c7cd](https://github.com/moostjs/moostjs/commit/957c7cd23cb3a5a1337a7d0a27e95880a6f6abcb))



## [0.7.33](https://github.com/moostjs/moostjs/compare/v0.7.32...v0.7.33) (2026-12-24)


### Bug Fixes

* **event-cli:** errors of an async onUnknownCommand reach onError; wooks 0.8.26 ([8cadea2](https://github.com/moostjs/moostjs/commit/8cadea2f0ad66370612ee203051c23447305fe0a))
* hot reload without type module, one scope per connection, clear error for an early Server injection ([f11ecb2](https://github.com/moostjs/moostjs/commit/f11ecb2cabf2ff7dd7cbb222098d1a46e146b09b))



## [0.7.32](https://github.com/moostjs/moostjs/compare/v0.7.31...v0.7.32) (2026-12-24)


### Bug Fixes

* @Circular with a typed parameter, @Inject on handler arguments, signals as process 1, NODE_ENV in builds ([4b34dee](https://github.com/moostjs/moostjs/commit/4b34deea70172198b36b9a3f5a7296823364f0fe))
* **cli:** text options stay text, help before a command, -h, no help for other events ([126b560](https://github.com/moostjs/moostjs/commit/126b5606c1069c84b39eeed7064f4b84cf1b1024))
* **create-moost:** bundled templates, failed renders answer 500, a page without SSR is not hydrated ([1c7aeb1](https://github.com/moostjs/moostjs/commit/1c7aeb1a677e79295dd3a828fa9a601a32556e15))
* **http:** response refs keep cookie attributes, @SetHeader sees the status that is sent, guard types ([f3d0e54](https://github.com/moostjs/moostjs/commit/f3d0e542d241b7a06a815eae1c096b1368b59c43))
* **otel:** a request span gets the error the request is answered with ([5e4c36e](https://github.com/moostjs/moostjs/commit/5e4c36e724b122c0f0c6bfa48f3db5fe15a8b63a))
* **swagger:** optional query fields, guards of controller and method, responses without a schema ([c1f3f73](https://github.com/moostjs/moostjs/commit/c1f3f73a1d6857017b6985d4fb96c74015d2df12))
* **vite:** prefix and ssrFetch act in dev and production, vitest can use the app's config ([b33fc02](https://github.com/moostjs/moostjs/commit/b33fc021c3d5521e8c92198836ae262c02b5012c))
* **wf:** the input of a schema step reaches @WorkflowParam('input') ([489d0d7](https://github.com/moostjs/moostjs/commit/489d0d711a659c89e58cdfb91468d8ccf36ad261))



## [0.7.31](https://github.com/moostjs/moostjs/compare/v0.7.30...v0.7.31) (2026-12-24)


### Bug Fixes

* **create-moost,otel:** the workflow starter runs; spans are recorded with @opentelemetry/api 1.10 ([b7665e5](https://github.com/moostjs/moostjs/commit/b7665e57f9177bf929130dc1143e8b10240df0bc))



## [0.7.30](https://github.com/moostjs/moostjs/compare/v0.7.29...v0.7.30) (2026-12-24)


### Features

* **event-http:** @UploadedFile, @FormParts and @BodyStream read uploads as streams; wooks 0.8.18 ([09f57c3](https://github.com/moostjs/moostjs/commit/09f57c369c5a0ead647a1258ef1046bad55df22a))



## [0.7.29](https://github.com/moostjs/moostjs/compare/v0.7.28...v0.7.29) (2026-12-24)


### Bug Fixes

* **moost:** logs, spans and getRoute() show the path the router answers ([f678cfa](https://github.com/moostjs/moostjs/commit/f678cfab94824b383c96571db85a7845a2120d76))



## [0.7.28](https://github.com/moostjs/moostjs/compare/v0.7.27...v0.7.28) (2026-12-24)


### Features

* **moost:** dispose hooks with phase 'drain' run while the adapters stop ([dd9c5d3](https://github.com/moostjs/moostjs/commit/dd9c5d34716e4989d4db6ec8681430f1979ba2b7))



## [0.7.27](https://github.com/moostjs/moostjs/compare/v0.7.26...v0.7.27) (2026-12-24)



## [0.7.26](https://github.com/moostjs/moostjs/compare/v0.7.25...v0.7.26) (2026-12-22)



## [0.7.25](https://github.com/moostjs/moostjs/compare/v0.7.24...v0.7.25) (2026-12-22)


### Bug Fixes

* **create-moost:** .gitignore, WebSocket outside the dev server, static files stay in their folder ([2b37ba1](https://github.com/moostjs/moostjs/commit/2b37ba1d1acd15d2ba7e5481aeec3819c7a02921))
* **event-cli:** the command runs once every adapter is ready ([538dcef](https://github.com/moostjs/moostjs/commit/538dcefdcaecbf0ea4c115eef033bc90e611661c))
* **event-http:** dispose ends busy and endless connections within disposeTimeout ([052e575](https://github.com/moostjs/moostjs/commit/052e575051499d3730400dc9bc127e3324cdb806))
* **event-wf:** Error replies refuse a step or flow, errors are logged with debug ([46704a2](https://github.com/moostjs/moostjs/commit/46704a27d69494c92ffc20dfdec02c7ae18b6592))
* **event-ws:** a refused connect or message is refused, not answered as success ([4f2f324](https://github.com/moostjs/moostjs/commit/4f2f3245dd377bd2533777cb6c8753c49af8b6e8))
* **moost:** an empty or pending guard reply never skips later guards, Error replies refuse, dispose runs adapters together ([3db7bc2](https://github.com/moostjs/moostjs/commit/3db7bc2d0c2e45134e466d7dd9f012cc747b57c7))
* **otel:** valid propagation headers, lazy thenables run once inside the span, no pushSpan ([3aae922](https://github.com/moostjs/moostjs/commit/3aae922bd4b5a1150377446c6f31b1e3dc04d6f0))
* **swagger:** valid 3.0 documents, component names, @All, YAML quoting ([80f046e](https://github.com/moostjs/moostjs/commit/80f046eb950a26efc75b55fa3a844de18a8ac423))
* **vite:** HEAD and error answers, reload cleanup of injected keys, dev and production shutdown ([3c8bd85](https://github.com/moostjs/moostjs/commit/3c8bd85e157761dca3b7e34dca41cb255c44410d))



## [0.7.24](https://github.com/moostjs/moostjs/compare/v0.7.23...v0.7.24) (2026-12-14)


### Performance Improvements

* **vite:** the SSR chunk map stores each lazy chunk's links once; modules point to them by index ([36ee1d4](https://github.com/moostjs/moostjs/commit/36ee1d403b315432f25212db297a94a3fbd75150))



## [0.7.23](https://github.com/moostjs/moostjs/compare/v0.7.22...v0.7.23) (2026-12-14)


### Features

* **vite:** SSR links the CSS and JS chunks of lazily loaded components rendered on the server (render returns modules) ([503e3a6](https://github.com/moostjs/moostjs/commit/503e3a61e68ace4729d705730a0eb5e1edac0c9c))



## [0.7.22](https://github.com/moostjs/moostjs/compare/v0.7.21...v0.7.22) (2026-12-08)


### Features

* **vite:** warn when vite build makes a development build (NODE_ENV=development from .env) ([54b45bf](https://github.com/moostjs/moostjs/commit/54b45bfee966d1568eda93dce0ac08bc0169a14e))



## [0.7.21](https://github.com/moostjs/moostjs/compare/v0.7.20...v0.7.21) (2026-12-07)


### Bug Fixes

* **event-wf:** take the wf runtime only through @wooksjs/event-wf (one declared range) ([ddfb284](https://github.com/moostjs/moostjs/commit/ddfb28464bc10a25cfc0b27d91ac5b4486ab7ec5))
* **vite:** read the build id without a member access on an await expression ([ec31aa5](https://github.com/moostjs/moostjs/commit/ec31aa581e886c65ca407bc74e6fff485c0e450e))


### Features

* **vite:** checkBuild() asks the server on demand which build it runs ([57f8655](https://github.com/moostjs/moostjs/commit/57f8655184a3ad52144c9b2c313087176a913bf8))



## [0.7.20](https://github.com/moostjs/moostjs/compare/v0.7.19...v0.7.20) (2026-12-07)



## [0.7.19](https://github.com/moostjs/moostjs/compare/v0.7.18...v0.7.19) (2026-12-07)


### Bug Fixes

* **moost:** dispose waits until no detached run is left, then refuses new ones ([e741d4b](https://github.com/moostjs/moostjs/commit/e741d4b92b8f2e33da8cda0121cfd012cec693ac))


### Features

* **vite:** build id per client build and watchBuild() helper to notice new deploys ([20b5067](https://github.com/moostjs/moostjs/commit/20b5067b07ce624997e5bae917887f08de1fae58))



## [0.7.18](https://github.com/moostjs/moostjs/compare/v0.7.17...v0.7.18) (2026-12-06)



## [0.7.17](https://github.com/moostjs/moostjs/compare/v0.7.16...v0.7.17) (2026-12-06)



## [0.7.16](https://github.com/moostjs/moostjs/compare/v0.7.15...v0.7.16) (2026-12-05)


### Bug Fixes

* **moost:** a sync before reply runs its raised after chain's error hooks, end and log once ([4d7eb7a](https://github.com/moostjs/moostjs/commit/4d7eb7acf71e88f4f7ae658f8bfc6dc0ae4eb533))


### Performance Improvements

* **event-http:** attach the response-close scope hold only when a DI scope is registered; add getControllerContext() ([43253e8](https://github.com/moostjs/moostjs/commit/43253e8abc7f35edc6efd60439f6c95d62ab5565))



## [0.7.15](https://github.com/moostjs/moostjs/compare/v0.7.14...v0.7.15) (2026-12-05)


### Performance Improvements

* throw a raised response once, push interceptor hooks, otel reads context slots directly ([8879d4a](https://github.com/moostjs/moostjs/commit/8879d4ae298e6a5806903ee8952ee5d052dd465b))



## [0.7.14](https://github.com/moostjs/moostjs/compare/v0.7.13...v0.7.14) (2026-12-02)



## [0.7.13](https://github.com/moostjs/moostjs/compare/v0.7.12...v0.7.13) (2026-11-29)


### Bug Fixes

* **vite:** backend builds target node20 instead of a bare 'node' that Vite 8 rejects ([e17b307](https://github.com/moostjs/moostjs/commit/e17b3072eec62c1d1e483c32d00b5a9067f31db0))



## [0.7.12](https://github.com/moostjs/moostjs/compare/v0.7.11...v0.7.12) (2026-11-29)



## [0.7.11](https://github.com/moostjs/moostjs/compare/v0.7.10...v0.7.11) (2026-11-26)



## [0.7.10](https://github.com/moostjs/moostjs/compare/v0.7.9...v0.7.10) (2026-11-26)


### Bug Fixes

* **moost:** an event keeps its own controller context; re-export renewStateToken ([27db369](https://github.com/moostjs/moostjs/commit/27db369ce25cc812379eaa576d459d21d3182964))



## [0.7.9](https://github.com/moostjs/moostjs/compare/v0.7.8...v0.7.9) (2026-11-25)


### Bug Fixes

* **moost:** log the lost-constructor-params warning when the inherited constructor throws ([5fadb26](https://github.com/moostjs/moostjs/commit/5fadb266a4316cc697de681fe0807cfe7ff808e6))



## [0.7.8](https://github.com/moostjs/moostjs/compare/v0.7.7...v0.7.8) (2026-11-25)


### Features

* **event-http:** re-export DEFAULT_FORWARD_HEADERS and securityHeaders ([fee4600](https://github.com/moostjs/moostjs/commit/fee46003e365befdfb6694afefe192ce29bf7acd))
* **moost:** inheritance audit names the routes a subclass drops ([af0095e](https://github.com/moostjs/moostjs/commit/af0095e3fdd50e050b365129598572753478a2dc))
* **vite:** headers option, SSR CSP nonce, use() middleware runs first in dev ([d6b5e4f](https://github.com/moostjs/moostjs/commit/d6b5e4f194ad8aa2fbdd4edbf4055d193486b6a9))



## [0.7.7](https://github.com/moostjs/moostjs/compare/v0.7.6...v0.7.7) (2026-11-24)



## [0.7.6](https://github.com/moostjs/moostjs/compare/v0.7.5...v0.7.6) (2026-11-07)


### Features

* **event-wf:** re-export resolveExpiresAt and WfPersistOptions; wooks 0.8.3, @prostojs/wf 0.3.1 (strategy.expiresAtFor) ([535470b](https://github.com/moostjs/moostjs/commit/535470b1da63c1b63ab3153d3f05dbe60d2bb80b))



## [0.7.5](https://github.com/moostjs/moostjs/compare/v0.7.4...v0.7.5) (2026-11-07)


### Features

* warn when two apps share the global Wooks router (claimWooks); translator context gets entry path/code/custom; setTranslator pathPrefix option ([3667498](https://github.com/moostjs/moostjs/commit/3667498465bbb1b68c4939d041bbd90b79f20844))
* wooks 0.8.2 — resumeOnly trigger list, TTrustProxyCapped re-export ([ce12dc5](https://github.com/moostjs/moostjs/commit/ce12dc561b9c89803a0c1f00a01f17cc9a580b05))



## [0.7.4](https://github.com/moostjs/moostjs/compare/v0.7.3...v0.7.4) (2026-11-06)


### Features

* **event-wf:** re-export hashWfHandle and WfHandleHashOptions; docs on hashing and revoking handles ([23a5b8b](https://github.com/moostjs/moostjs/commit/23a5b8b7446b7f73099aae9b41ca28a0c9770a32))
* **moost:** setTranslator scope option — per-tenant wording with scoped translation partitions and keys ([ba44bad](https://github.com/moostjs/moostjs/commit/ba44bad9995b8a93ebc6f59a136f8f1cc1c8b77f))



## [0.7.3](https://github.com/moostjs/moostjs/compare/v0.7.2...v0.7.3) (2026-11-05)


### Features

* **moost:** i18n — setTranslator with a map or function and locales, registerMessages, useTranslation, translated error bodies and Accept-Language locale by default ([85a19c1](https://github.com/moostjs/moostjs/commit/85a19c1131a9f4a06a7bef79d6dffc63c78f1479))



## [0.7.2](https://github.com/moostjs/moostjs/compare/v0.7.1...v0.7.2) (2026-11-03)


### Bug Fixes

* **moost:** interceptors, pipes and auth transports accumulate along extends under @Inherit(), so a subclass guard no longer drops the base error mapping ([4a080f3](https://github.com/moostjs/moostjs/commit/4a080f38b9a8e9e3f1018bbfcc8761be69b4aaab))



## [0.7.1](https://github.com/moostjs/moostjs/compare/v0.7.0...v0.7.1) (2026-11-03)


### Bug Fixes

* **create-moost:** http template pins @wooksjs/http-static ^0.8.0; drop the glob override ([f1e3d36](https://github.com/moostjs/moostjs/commit/f1e3d360d7ea7285d62b29d0f40bc22124d02012))



# [0.7.0](https://github.com/moostjs/moostjs/compare/v0.6.53...v0.7.0) (2026-10-21)

Minor release: breaking changes below. All packages now build on wooks 0.8.0.

### Breaking changes

- **wooks 0.8.0** (all its breaking changes apply; see the [wooks 0.8.0 changelog](https://github.com/wooksjs/wooksjs/blob/main/CHANGELOG.md)): PUT/PATCH/DELETE with a body default to 200; numeric durations are seconds; proxies are untrusted by default and `@Ip({ trustProxy: true })` is deprecated (one hop, right-most `X-Forwarded-For`; configure `trustProxy` on the app instead); workflow trigger refusals are thrown `HttpError`s with a `code`; `allow: []` denies every workflow and `allow`/`block` apply on resume too; error responses carry `Cache-Control: no-store` (this replaces a `cache-control` set with `@SetHeader(…, { when: 'error' | 'always' })`); programmatic `fetch()` without a peer has an unknown client address.
- **`@moostjs/event-wf`** requires `@prostojs/wf` ^0.3.0. `MoostWf` wraps its `WooksWf` instance's `start`/`resume` so every run releases its scope: create `createOutletHandler(wooksWf)` after `new MoostWf(wooksWf)`, or use `MoostWf.handleOutlet`.
- **Interceptors:** after and error hooks run as one chain over the current value, innermost first. Each hook sees the previous hook's result (the original is the optional third argument, or `useInterceptOriginal()`).
  - An outer error-only hook (logger, audit) no longer sees an error that an inner hook recovered with a non-Error `reply()`; read `original` in its `after` hook instead.
  - An outer `after` envelope also wraps error bodies produced by error hooks.
  - An Error replied by an error hook after a handler throw is now thrown (HTTP output is unchanged; CLI and workflow adapters see a throw).
  - An error thrown in an after hook (also a non-Error) reaches the error hooks of the interceptors after it.
  - Internal `InterceptorHandler` API: `after`/`onError` are replaced by `hooks`, `fireAfter(response, raised)`, `raised` and `countHooks`.
- **`@moostjs/event-http`:** `@Query()` resolves `{}` instead of `undefined` when there is no query string.
- **`@moostjs/vite`:** an unmatched route under `prefix` returns Moost's JSON 404 (after a static-file attempt for GET/HEAD) instead of the SPA or SSR page. `prefixFallthrough: true` keeps the old behaviour.
- **`@moostjs/swagger`:** default response codes follow the runtime rule (POST with a body 201, other methods with a body 200, no body 204).
- **`dispose()`** awaits in-flight `runDetached` runs before the dispose hooks and ignores hooks registered after `dispose()` was called.

### Features

- `app.runDetached(name, fn)` (work outside any request, with its own event scope) and `app.addDisposeHook(fn, { priority })`.
- `@Locale()`, `useLocale`, and a translate hook: `setTranslator(fn)` / `useTranslate()` (the app brings its own i18n library).
- `MoostWf.mint()`, `MoostWf.resolveSchemaId()`, `normalizeWfId` re-export; re-exports of the new wooks 0.8 types and helpers.
- `MoostHttp.fetch(request, { remoteAddress })` for fetch runtimes.

### Fixes

- In-process `request()`/`fetch()` and pipelined HTTP/1.1 requests release their DI scope correctly (no leak; one `'close'` listener per connection).
- Workflow run scopes are released whoever starts the run; a run's `cleanup` runs before its scope is released.
- `sirv` is a regular dependency of `@moostjs/vite`.
- Errors raised by error hooks are logged under `logErrors`.



## [0.6.53](https://github.com/moostjs/moostjs/compare/v0.6.52...v0.6.53) (2026-10-19)



## [0.6.52](https://github.com/moostjs/moostjs/compare/v0.6.51...v0.6.52) (2026-10-10)



## [0.6.51](https://github.com/moostjs/moostjs/compare/v0.6.50...v0.6.51) (2026-10-10)


### Features

* **otel:** middleware mode — attach to the host server span, http.route, no spans for host-served requests (wooks 0.7.29) ([5366963](https://github.com/moostjs/moostjs/commit/53669639e86ba330c7097ce271e6816cdd9be060))



## [0.6.50](https://github.com/moostjs/moostjs/compare/v0.6.49...v0.6.50) (2026-10-09)


### Bug Fixes

* **event-http:** @Compress method-level replaces class-level, skip non-HTTP events ([bc6890b](https://github.com/moostjs/moostjs/commit/bc6890bfff7939793b5dd7c0f8d65e72c6d8a2c5))
* **event-http:** HTTP-only decorators skip non-HTTP events, incl. workflow children of a request ([a1cecd2](https://github.com/moostjs/moostjs/commit/a1cecd27d9a24e4dce43af5447c891501fbbb741))
* **otel:** attach HTTP events to the instrumentation server span (httpKind.name), tolerate 404s ([9264d0f](https://github.com/moostjs/moostjs/commit/9264d0f7c8c059b10c8ce119e01746ef653c11fb))
* **otel:** bounded 404 span name/metric route, INTERNAL span for in-process HTTP requests ([5e792f0](https://github.com/moostjs/moostjs/commit/5e792f0d31beab6b1a5e4e744dd6ae0ed97feacc))



## [0.6.49](https://github.com/moostjs/moostjs/compare/v0.6.48...v0.6.49) (2026-10-09)


### Features

* vite precompression + asset cache headers, @Compress decorator, wooks 0.7.28 ([2c5d00d](https://github.com/moostjs/moostjs/commit/2c5d00d5943f229e3bdad6b6160aed71c08d3f80))



## [0.6.48](https://github.com/moostjs/moostjs/compare/v0.6.47...v0.6.48) (2026-10-09)


### Performance Improvements

* **moost:** cached interceptor defs, lazy event scope, bind-time pipe metas; fix pipes and injector ([421bbb3](https://github.com/moostjs/moostjs/commit/421bbb329f2de3033c0543e37866c5694652b976))



## [0.6.47](https://github.com/moostjs/moostjs/compare/v0.6.46...v0.6.47) (2026-10-08)


### Bug Fixes

* **moost:** addInitHook after init runs once without being stored ([4fc4114](https://github.com/moostjs/moostjs/commit/4fc41149ddc6450df44c7321841d53d11856157b))



## [0.6.46](https://github.com/moostjs/moostjs/compare/v0.6.45...v0.6.46) (2026-10-08)


### Features

* **moost:** app.addInitHook — programmatic init hooks in the @MoostInit pass ([c2a9a9c](https://github.com/moostjs/moostjs/commit/c2a9a9c7d5163ed612f1c469d56323fdfcfb2d2d))



## [0.6.45](https://github.com/moostjs/moostjs/compare/v0.6.44...v0.6.45) (2026-10-06)


### Features

* **moost:** replace-registry introspection and override:false default registrations ([dcd4b33](https://github.com/moostjs/moostjs/commit/dcd4b338515d3fff8824a1d7b9a111085fbb1770))



## [0.6.44](https://github.com/moostjs/moostjs/compare/v0.6.43...v0.6.44) (2026-10-03)


### Bug Fixes

* **vite:** dev split check ignores devDependencies (build plugins) ([4d4d66b](https://github.com/moostjs/moostjs/commit/4d4d66bc4c49ad8ac1a1ac25dcb51a1c8730e3e1))



## [0.6.43](https://github.com/moostjs/moostjs/compare/v0.6.42...v0.6.43) (2026-10-03)


### Features

* **moost:** withControllerContext, MoostHttp.invoke, adapter brand, single dev adapter copy ([67ad514](https://github.com/moostjs/moostjs/commit/67ad514a786ca98609c44b01850901fec0db1e20))



## [0.6.42](https://github.com/moostjs/moostjs/compare/v0.6.41...v0.6.42) (2026-09-30)


### Bug Fixes

* **moost:** own DI scope per event; keep HTTP scope until response closes and handler settles ([350fdf8](https://github.com/moostjs/moostjs/commit/350fdf8d3f81b659d6b54d4c02831581af05efbd))



## [0.6.41](https://github.com/moostjs/moostjs/compare/v0.6.40...v0.6.41) (2026-09-29)


### Bug Fixes

* **moost:** key DI class tokens by constructor identity (infact 0.6), not source text ([345105e](https://github.com/moostjs/moostjs/commit/345105e70f5011ff90c121dc0cd8ca13768eeed2))
* **vite:** bake SSR defines for client-only builds; dispose every singleton on full reboot ([1b252d3](https://github.com/moostjs/moostjs/commit/1b252d3a5afcaa4307833b982bac3bcce71bc9b8))



## [0.6.40](https://github.com/moostjs/moostjs/compare/v0.6.39...v0.6.40) (2026-09-29)


### Bug Fixes

* **event-http:** release the event DI scope when the response closes, not on request body end ([de59e8d](https://github.com/moostjs/moostjs/commit/de59e8d213c09c77c4df573d802882a8a6deb4b0))



## [0.6.39](https://github.com/moostjs/moostjs/compare/v0.6.38...v0.6.39) (2026-09-23)


### Features

* **vite:** prod server host option, listen() resolves with the bound server, rejects on bind error ([0e7028d](https://github.com/moostjs/moostjs/commit/0e7028d01f5a982a953eb37f3361cd65559fdc3f))



## [0.6.38](https://github.com/moostjs/moostjs/compare/v0.6.37...v0.6.38) (2026-09-23)


### Bug Fixes

* **vite:** HMR ejects dependants at every depth through one fixed-point pass ([cdab0f6](https://github.com/moostjs/moostjs/commit/cdab0f62b1fcddb8e8e58c744b3cc38d0d3bdd50))



## [0.6.37](https://github.com/moostjs/moostjs/compare/v0.6.36...v0.6.37) (2026-09-17)


### Bug Fixes

* **vite:** boot awaits app.init() and 502s before the captured middleware; reload/failed-start tests ([12f8e95](https://github.com/moostjs/moostjs/commit/12f8e9521c962b62feebd18accdcc12e5952061f))


### Features

* **moost): app.disposeOnSignals(:** one shutdown listener per signal, re-targeted on entry re-execution ([dce7730](https://github.com/moostjs/moostjs/commit/dce7730c35964f4a878bf5537161704d8224482f))



## [0.6.36](https://github.com/moostjs/moostjs/compare/v0.6.35...v0.6.36) (2026-09-17)


### Features

* **moost:** @MoostDispose + Moost.dispose() lifecycle; adapters onDispose; vite awaits disposal of ejected instances ([f58781a](https://github.com/moostjs/moostjs/commit/f58781a5c78357d890e85c73dff5a0a8a7c2c33e))
* **vite:** ssrExternalCheck reads the real bundled set and watches @atscript/* too (packages option) ([faff767](https://github.com/moostjs/moostjs/commit/faff767e635bf16c5958cc478fe11987f83be524))
* **vite:** warn at build time when an externalized dep depends on the bundled moost/wooks runtime (ssrExternalCheck) ([b8c7831](https://github.com/moostjs/moostjs/commit/b8c783127ba325fb0849f7d2c3d34121f7483c4f))



## [0.6.35](https://github.com/moostjs/moostjs/compare/v0.6.34...v0.6.35) (2026-07-29)



## [0.6.34](https://github.com/moostjs/moostjs/compare/v0.6.33...v0.6.34) (2026-07-24)


### Bug Fixes

* **moost:** getInstanceOwnMethods/getInstanceOwnProps classify by descriptor — never invoke accessors ([c3f0c62](https://github.com/moostjs/moostjs/commit/c3f0c6279aea19390a7b5028b45a990874868a20))



## [0.6.33](https://github.com/moostjs/moostjs/compare/v0.6.32...v0.6.33) (2026-07-17)



## [0.6.32](https://github.com/moostjs/moostjs/compare/v0.6.31...v0.6.32) (2026-07-16)


### Features

* **moost:** DI diagnostics, controller group prefixes, @Params paramSource, inheritance audit ([f25c8e1](https://github.com/moostjs/moostjs/commit/f25c8e1b68c269b425d9399abd9ba1cf07ac831e))
* **swagger:** derive schemas from atscript annotated types via toJsonSchema ([c8a253a](https://github.com/moostjs/moostjs/commit/c8a253a25a7a0f58085a3b16e7e1202d8887d1c2))



## [0.6.31](https://github.com/moostjs/moostjs/compare/v0.6.30...v0.6.31) (2026-07-11)


### Features

* **vite:** pass page request into SSR render(url, ctx), run renders in an HTTP context so self-fetches carry viewer identity (wooks 0.7.20) ([3569a92](https://github.com/moostjs/moostjs/commit/3569a92d503796b79c1833bf690224ecd53a6c15))



## [0.6.30](https://github.com/moostjs/moostjs/compare/v0.6.29...v0.6.30) (2026-07-11)


### Bug Fixes

* **vite:** run HMR DI cleanup under the reload lock, coalesce hot-update waves, add stale-boot diagnostics ([3524e33](https://github.com/moostjs/moostjs/commit/3524e337808fda7c58a4dcdce23901528901f0ee))


### Features

* **moost:** merge parent metadata into decorated overrides under @Inherit(), add @Inherit(false) opt-out and bare-param inheritance ([acf06b3](https://github.com/moostjs/moostjs/commit/acf06b370ff0d76abb2497f018d090dfac7b3c8e))



## [0.6.29](https://github.com/moostjs/moostjs/compare/v0.6.28...v0.6.29) (2026-07-07)


### Features

* **vite:** SSR render() may return head, status, and headers ([6b6cacb](https://github.com/moostjs/moostjs/commit/6b6cacbe6c06e9fc28de3d3a2438825cfa4f86e2))



## [0.6.28](https://github.com/moostjs/moostjs/compare/v0.6.27...v0.6.28) (2026-06-18)



## [0.6.27](https://github.com/moostjs/moostjs/compare/v0.6.26...v0.6.27) (2026-06-11)


### Bug Fixes

* optimization ([ae659f4](https://github.com/moostjs/moostjs/commit/ae659f40ca8983219dda8ab1c37a33c3cea8cfb4))
* **vite:** accept multiple prefix mounts and keep omitted-prefix prod routing identical to dev ([71d7dd0](https://github.com/moostjs/moostjs/commit/71d7dd06a53a4c80a40220f67ab1d414063b987a))



## [0.6.26](https://github.com/moostjs/moostjs/compare/v0.6.25...v0.6.26) (2026-06-10)


### Bug Fixes

* resolve framework bugs, bump wooks to 0.7.19, drop deprecated @moostjs/arbac, and overhaul docs/skill/wiki accuracy ([4dab182](https://github.com/moostjs/moostjs/commit/4dab182c8be980fda9d1d026fd223c59c91cbed8))
* **vite:** scope dev hot reload to the Moost entry graph, keep Vite default HMR for client and SSR render modules ([33b5661](https://github.com/moostjs/moostjs/commit/33b56612e6fecaa9d0f902757a502cf117463bff))



## [0.6.25](https://github.com/moostjs/moostjs/compare/v0.6.24...v0.6.25) (2026-06-08)


### Bug Fixes

* **vite:** re-capture MoostHttp.listen on HMR reload to prevent EADDRINUSE on entry-graph edits ([a412e36](https://github.com/moostjs/moostjs/commit/a412e36d4e7a7d7df51415639b06e4f1de01c2c8))



## [0.6.24](https://github.com/moostjs/moostjs/compare/v0.6.23...v0.6.24) (2026-06-07)


### Bug Fixes

* **vite:** bake Moost entry as a built input and keep wooks runtime a single instance ([60bcff2](https://github.com/moostjs/moostjs/commit/60bcff2e321bb3501dfccdce12192b4bf3b99f34))



## [0.6.23](https://github.com/moostjs/moostjs/compare/v0.6.22...v0.6.23) (2026-06-05)


### Bug Fixes

* **event-wf:** honor @StepTTL on requireInput() re-pause throw path (closes [#1](https://github.com/moostjs/moostjs/issues/1)) ([3c30ac1](https://github.com/moostjs/moostjs/commit/3c30ac186c169a90f390eaf7ccc3ed32ce07bc4e))



## [0.6.22](https://github.com/moostjs/moostjs/compare/v0.6.21...v0.6.22) (2026-06-02)


### Bug Fixes

* **moost:** make getHandlerPaths robust to Moost-like stubs (fall back to getControllersOverview) ([d2b1cd1](https://github.com/moostjs/moostjs/commit/d2b1cd1e9cd0361dbf717caff8373389395f0c17))



## [0.6.21](https://github.com/moostjs/moostjs/compare/v0.6.20...v0.6.21) (2026-06-02)


### Features

* **moost:** add @MoostInit application-init hook and handler-path helpers ([8156397](https://github.com/moostjs/moostjs/commit/81563973cd37e6f40e954050eb168c5e37437085))



## [0.6.20](https://github.com/moostjs/moostjs/compare/v0.6.19...v0.6.20) (2026-05-31)



## [0.6.19](https://github.com/moostjs/moostjs/compare/v0.6.18...v0.6.19) (2026-05-31)


### Bug Fixes

* **moost:** intern context keys via globalKey to survive duplicate module loads ([a24754f](https://github.com/moostjs/moostjs/commit/a24754fec74acb8ae818d54db0da39cd201e9abf))
* **vite:** serialize HMR reloads to prevent mid-reload request races ([08ba00c](https://github.com/moostjs/moostjs/commit/08ba00cec66de3599fdc09b5aadfbbaa47c74ff9))



## [0.6.18](https://github.com/moostjs/moostjs/compare/v0.6.17...v0.6.18) (2026-05-28)


### Features

* **event-wf:** adopt wooksjs 0.7.16 strategy registry + opts-bag start/resume ([c8dd83b](https://github.com/moostjs/moostjs/commit/c8dd83bae073ebecbb103e9565fcadcc34726a91))



## [0.6.17](https://github.com/moostjs/moostjs/compare/v0.6.16...v0.6.17) (2026-05-26)


### Bug Fixes

* fix bundle externals ([97f5f1b](https://github.com/moostjs/moostjs/commit/97f5f1b552a1eed6c0351ca2ed5166b6464ed380))



## [0.6.16](https://github.com/moostjs/moostjs/compare/v0.6.15...v0.6.16) (2026-05-26)



## [0.6.15](https://github.com/moostjs/moostjs/compare/v0.6.14...v0.6.15) (2026-05-21)


### Bug Fixes

* **vite:** honor user-set ssr.noExternal in middleware-mode SSR build ([e60c48b](https://github.com/moostjs/moostjs/commit/e60c48b87bcfcf83db4f116cd2b76117c61e067f))



## [0.6.14](https://github.com/moostjs/moostjs/compare/v0.6.13...v0.6.14) (2026-05-20)


### Bug Fixes

* **vite:** mark __MOOST_ENTRY__ import [@vite-ignore](https://github.com/vite-ignore) so SSR build resolves it at runtime ([ef739fe](https://github.com/moostjs/moostjs/commit/ef739febfe0ae4ad4c8a797d807d4d39b6f31683))



## [0.6.13](https://github.com/moostjs/moostjs/compare/v0.6.12...v0.6.13) (2026-05-20)



## [0.6.12](https://github.com/moostjs/moostjs/compare/v0.6.11...v0.6.12) (2026-05-20)



## [0.6.11](https://github.com/moostjs/moostjs/compare/v0.6.10...v0.6.11) (2026-05-20)


### Bug Fixes

* **create-moost:** await listen/init and register controllers first in SSR template ([8448d4b](https://github.com/moostjs/moostjs/commit/8448d4b7455c7a07810b4e99a7c11c32bb6bb09e))
* **vite:** bundle prod-server.mjs and stop externalizing consumer deps for SSR ([96cccdf](https://github.com/moostjs/moostjs/commit/96cccdfda2bd124219eec3a1506f78223092bdf8))
* **vite:** bundle-everything for SSR build, selective noExternal in dev ([cac80c5](https://github.com/moostjs/moostjs/commit/cac80c5d1c4ed4461f693c51907bf36ee82101db))
* **vite:** wait for MoostHttp.listen capture across async entries ([8264da9](https://github.com/moostjs/moostjs/commit/8264da907382a5bd890709056e49a9c0e5eae783))



## [0.6.10](https://github.com/moostjs/moostjs/compare/v0.6.9...v0.6.10) (2026-05-15)


### Bug Fixes

* **deps:** override postcss to >=8.5.10 to address GHSA-qx2v-qp2m-jg93 ([d1cf5cd](https://github.com/moostjs/moostjs/commit/d1cf5cda685643164d81e8372d21444f5170a283))



## [0.6.9](https://github.com/moostjs/moostjs/compare/v0.6.8...v0.6.9) (2026-05-07)


### Bug Fixes

* **deps:** bump vite to patched versions to address CVE-2026-39363/39364 ([372c2e4](https://github.com/moostjs/moostjs/commit/372c2e4a01b792a377876bc65cfc1aac22b68b09))



## [0.6.8](https://github.com/moostjs/moostjs/compare/v0.6.7...v0.6.8) (2026-04-22)


### Bug Fixes

* add explicit rootDir for TypeScript 6.0 compatibility ([10d4e6c](https://github.com/moostjs/moostjs/commit/10d4e6c9cd1492b2bb6c4ccfee971d3ee17a532e))



## [0.6.7](https://github.com/moostjs/moostjs/compare/v0.6.6...v0.6.7) (2026-04-14)


### Bug Fixes

* resolve dependabot alerts, unify vite to single version ([334e073](https://github.com/moostjs/moostjs/commit/334e07355a704394ebdb766f5212d5fb31c81071))


### Features

* unified AI skill, fix docs and skill errors, update wooks deps ([a1a3d15](https://github.com/moostjs/moostjs/commit/a1a3d15c5b0362d8d1a87e52465b1c949063dec9))



## [0.6.6](https://github.com/moostjs/moostjs/compare/v0.6.5...v0.6.6) (2026-03-24)


### Features

* **moost:** add getPrefix() to useControllerContext for runtime access to computed controller prefix ([3596b6c](https://github.com/moostjs/moostjs/commit/3596b6c87f8e933448240ccf7f473ba999e2bbe2))



## [0.6.5](https://github.com/moostjs/moostjs/compare/v0.6.4...v0.6.5) (2026-03-23)


### Features

* **event-wf:** add workflow outlets support with handleOutlet, StepTTL, and docs ([596671e](https://github.com/moostjs/moostjs/commit/596671e7a37b7b3e41150f374d281d9dff1025b0))



## [0.6.4](https://github.com/moostjs/moostjs/compare/v0.6.3...v0.6.4) (2026-03-22)


### Features

* add serverEntry option, simplify vite plugin code, and update docs ([9e1e889](https://github.com/moostjs/moostjs/commit/9e1e8896f17e778761a2aa7a5806be0397bb626f))



## [0.6.3](https://github.com/moostjs/moostjs/compare/v0.6.2...v0.6.3) (2026-03-21)


### Bug Fixes

* moost-vite externals fix ([cc41404](https://github.com/moostjs/moostjs/commit/cc41404380ddc82c86a8c43faad615e3ff41b027))


### Features

* add SSR local fetch, middleware mode, pnpm catalog, and vite 8 upgrade ([68e9fe3](https://github.com/moostjs/moostjs/commit/68e9fe36ec08fa407767ca015454ac7bded2a63e))
* add Vue + Moost SSR template to create-moost, fix dye/rewrite build constants ([9098015](https://github.com/moostjs/moostjs/commit/9098015506c34131517bc08bafa4337ddb6cbcc1))



## [0.6.2](https://github.com/moostjs/moostjs/compare/v0.6.1...v0.6.2) (2026-02-27)



## [0.6.1](https://github.com/moostjs/moostjs/compare/v0.6.0...v0.6.1) (2026-02-26)



# [0.6.0](https://github.com/moostjs/moostjs/compare/v0.5.33...v0.6.0) (2026-02-26)


### Bug Fixes

* fix tsconfig paths, moduleResolution, and missing type:module across workspace ([0e62eab](https://github.com/moostjs/moostjs/commit/0e62eab041d1d3f7caa18ccf85c2380e655ba7e5))
* minor fixes in vite and swagger ([3e3fb34](https://github.com/moostjs/moostjs/commit/3e3fb34417da91d54dc6f47008c8dfec449c5e34))
* resolve high severity dependabot alert for minimatch ReDoS (CVE-2026-26996) ([6b67dfe](https://github.com/moostjs/moostjs/commit/6b67dfea5552c707fec3931ea37fd03c11bbb8f8))
* **swagger:** add 3.1.0 support ([2c2670b](https://github.com/moostjs/moostjs/commit/2c2670b7d39e546ac666213c24dc929b335df21a))
* **swagger:** add security schemas ([c0d448b](https://github.com/moostjs/moostjs/commit/c0d448b38aa3854be801384c1ca2655301e0b1af))


### Performance Improvements

* optimization ([9d2c1a5](https://github.com/moostjs/moostjs/commit/9d2c1a5a3f5c24734f09e1bb18388286ee1f3046))
* optimization ([942baa2](https://github.com/moostjs/moostjs/commit/942baa26eeb3d5aee02a4bd46d59adee6b06bf82))
* optimize performance ([fc46478](https://github.com/moostjs/moostjs/commit/fc4647886fb0919dd83dddafe35e0c6ad6ea6a78))
* optimized ([3e6f392](https://github.com/moostjs/moostjs/commit/3e6f3923ea1e45e3d5b6f801fff9ed8e01d4d534))



## [0.5.33](https://github.com/moostjs/moostjs/compare/v0.5.32...v0.5.33) (2025-09-18)

### Features

- **swagger:** update swagger module to work with atscript; update docs ([67855f9](https://github.com/moostjs/moostjs/commit/67855f91387ac3e9a44fec429652989da7792e0e))

## [0.5.32](https://github.com/moostjs/moostjs/compare/v0.5.31...v0.5.32) (2025-07-03)

## [0.5.31](https://github.com/moostjs/moostjs/compare/v0.5.30...v0.5.31) (2025-06-26)

### Bug Fixes

- imports ([2ef88a2](https://github.com/moostjs/moostjs/commit/2ef88a22e5f34a225961d0f5ce1b06f1d9905d19))

### Features

- add instantiate cb into pipes meta ([567b82c](https://github.com/moostjs/moostjs/commit/567b82cb5eed2dc4744eb5c3a350d2fea84eb7d0))

## [0.5.30](https://github.com/moostjs/moostjs/compare/v0.5.29...v0.5.30) (2025-06-26)

### Bug Fixes

- deprecate zod, improve vite plugin ([32897b1](https://github.com/moostjs/moostjs/commit/32897b16d17976d2d1173ca5ef3b695542f1e003))
- minor fixes ([d29072b](https://github.com/moostjs/moostjs/commit/d29072b118c52e9d69259565c1bba49c8192f165))

### Features

- **moost:** add ApplyDecorators decorator ([4053a4c](https://github.com/moostjs/moostjs/commit/4053a4c1f40dc62a324e921c04f50c757aa78440))

## [0.5.29](https://github.com/moostjs/moostjs/compare/v0.5.28...v0.5.29) (2025-04-29)

### Bug Fixes

- fix import from moost ([67175e3](https://github.com/moostjs/moostjs/commit/67175e37caf83182f4a132827ed0fec4c1a88d95))

## [0.5.28](https://github.com/moostjs/moostjs/compare/v0.5.27...v0.5.28) (2025-04-29)

### Features

- add decorators for http limits ([2a0f6c6](https://github.com/moostjs/moostjs/commit/2a0f6c650941a527aaf74e3eab2aec249d11459c))

## [0.5.27](https://github.com/moostjs/moostjs/compare/v0.5.26...v0.5.27) (2025-02-11)

### Features

- **arbac:** add @prostojs/arbac support ([d33cccf](https://github.com/moostjs/moostjs/commit/d33cccf09bc2b5a2c57d9f912f923af3a63af6d8))

## [0.5.26](https://github.com/moostjs/moostjs/compare/v0.5.25...v0.5.26) (2025-02-10)

### Bug Fixes

- **cli:** update template ([56760b0](https://github.com/moostjs/moostjs/commit/56760b05e7fd55557f2d76aa8d53c1e4c20813e9))

## [0.5.25](https://github.com/moostjs/moostjs/compare/v0.5.24...v0.5.25) (2025-02-10)

### Bug Fixes

- **cli:** fix template ([a92dc14](https://github.com/moostjs/moostjs/commit/a92dc148b82853a0f7e816eefa30bf712d07239e))

## [0.5.24](https://github.com/moostjs/moostjs/compare/v0.5.23...v0.5.24) (2025-02-10)

### Features

- **cli:** update template ([35a8efb](https://github.com/moostjs/moostjs/commit/35a8efb3822e0b55e651a9cdf4eb373b6760a5a8))

## [0.5.23](https://github.com/moostjs/moostjs/compare/v0.5.22...v0.5.23) (2025-02-10)

### Bug Fixes

- **cli:** fix quick cli ([36e6595](https://github.com/moostjs/moostjs/commit/36e65952bbfafd55e91bc26aa5fa6da0db33efee))

## [0.5.22](https://github.com/moostjs/moostjs/compare/v0.5.21...v0.5.22) (2025-02-10)

### Features

- **cli:** add CliApp (quck cli app starter) ([68a1014](https://github.com/moostjs/moostjs/commit/68a1014ab3950586e8ad182eca5fdd00598db504))

## [0.5.21](https://github.com/moostjs/moostjs/compare/v0.5.20...v0.5.21) (2025-01-13)

### Bug Fixes

- **vite:** add externals support ([f93e074](https://github.com/moostjs/moostjs/commit/f93e074e022aa8750a1626dce45f6652bc5f2f24))

## [0.5.20](https://github.com/moostjs/moostjs/compare/v0.5.19...v0.5.20) (2025-01-13)

### Bug Fixes

- **vite:** add merge cfg ([f406785](https://github.com/moostjs/moostjs/commit/f4067851b923d625b001334eee7adfae35208e14))

## [0.5.19](https://github.com/moostjs/moostjs/compare/v0.5.18...v0.5.19) (2025-01-13)

### Bug Fixes

- **vite:** fix builds and vitest compatibility ([4bc25f6](https://github.com/moostjs/moostjs/commit/4bc25f69ff5a45a0eb9023b4a7bfd1705c46fcf5))

## [0.5.18](https://github.com/moostjs/moostjs/compare/v0.5.17...v0.5.18) (2025-01-05)

### Features

- add provide support for param ([9e5bfb4](https://github.com/moostjs/moostjs/commit/9e5bfb4d554ad3ab141bf20b0b50e020919c8cd3))

## [0.5.17](https://github.com/moostjs/moostjs/compare/v0.5.16...v0.5.17) (2025-01-05)

### Bug Fixes

- scoped DI ([ec8133b](https://github.com/moostjs/moostjs/commit/ec8133b6a461fdac96f021222c92a8bac16574c8))

## [0.5.16](https://github.com/moostjs/moostjs/compare/v0.5.15...v0.5.16) (2025-01-05)

### Features

- add scoped DI support ([e0b5b7c](https://github.com/moostjs/moostjs/commit/e0b5b7c2ca58e5ac386b17c1db08900ace2587da))

## [0.5.15](https://github.com/moostjs/moostjs/compare/v0.5.14...v0.5.15) (2025-01-05)

## [0.5.14](https://github.com/moostjs/moostjs/compare/v0.5.12...v0.5.14) (2024-12-30)

### Bug Fixes

- **wf:** set Moost as controller context in wf init ([0d186dc](https://github.com/moostjs/moostjs/commit/0d186dc021272daf7269d755e65c1dd7283be3e7))

## [0.5.13](https://github.com/moostjs/moostjs/compare/v0.5.12...v0.5.13) (2024-12-30)

### Bug Fixes

- **wf:** set Moost as controller context in wf init ([0d186dc](https://github.com/moostjs/moostjs/commit/0d186dc021272daf7269d755e65c1dd7283be3e7))

## [0.5.12](https://github.com/moostjs/moostjs/compare/v0.5.11...v0.5.12) (2024-12-30)

### Bug Fixes

- fix moost logger injection ([500a570](https://github.com/moostjs/moostjs/commit/500a57025c616ae539f2eda22629538472e4d449))

## [0.5.11](https://github.com/moostjs/moostjs/compare/v0.5.10...v0.5.11) (2024-12-29)

### Bug Fixes

- **create-moost:** fix tsconfig ([71284a5](https://github.com/moostjs/moostjs/commit/71284a5001c94d57ad53f2c8da4e1c20cbe96d74))

## [0.5.10](https://github.com/moostjs/moostjs/compare/v0.5.9...v0.5.10) (2024-12-29)

### Bug Fixes

- **vite:** ignore Object dependencies ([66507f3](https://github.com/moostjs/moostjs/commit/66507f38e111c72e2e95cb2333a65fa769381f29))

## [0.5.9](https://github.com/moostjs/moostjs/compare/v0.5.8...v0.5.9) (2024-12-29)

### Bug Fixes

- fix infact run pipes ([1729d41](https://github.com/moostjs/moostjs/commit/1729d41e61b68c55ee6cdc06e202333e2e788d69))

## [0.5.8](https://github.com/moostjs/moostjs/compare/v0.5.7...v0.5.8) (2024-12-29)

### Bug Fixes

- fix InjectMoostLogger ([e366174](https://github.com/moostjs/moostjs/commit/e36617452ab1f0c65e05941a73241e85bd21969f))

## [0.5.7](https://github.com/moostjs/moostjs/compare/v0.5.6...v0.5.7) (2024-12-29)

### Bug Fixes

- improve infact logging ([f538fa3](https://github.com/moostjs/moostjs/commit/f538fa3233bde0ff4ad7f0a9378f83c2f120f74c))

## [0.5.6](https://github.com/moostjs/moostjs/compare/v0.5.5...v0.5.6) (2024-12-29)

### Bug Fixes

- improve infact logging ([b51e2f8](https://github.com/moostjs/moostjs/commit/b51e2f8ef30277a7a0fbd06c0d30d2ff817b83d0))
- improve infact logging ([4ba2de0](https://github.com/moostjs/moostjs/commit/4ba2de0fab6cb505aa048ea417d928d5771144cb))

## [0.5.5](https://github.com/moostjs/moostjs/compare/v0.5.4...v0.5.5) (2024-12-29)

## [0.5.4](https://github.com/moostjs/moostjs/compare/v0.5.3...v0.5.4) (2024-12-29)

### Bug Fixes

- fix logging ([4162011](https://github.com/moostjs/moostjs/commit/4162011261ade88b9689d4966b6af2b5b39fd845))

## [0.5.3](https://github.com/moostjs/moostjs/compare/v0.5.2...v0.5.3) (2024-12-29)

### Bug Fixes

- export logger decorators ([2a1e537](https://github.com/moostjs/moostjs/commit/2a1e53779c23586ef0c67d803568adc2249545d2))

## [0.5.2](https://github.com/moostjs/moostjs/compare/v0.5.1...v0.5.2) (2024-12-29)

### Features

- **vite:** more controls on logging ([2cc38f1](https://github.com/moostjs/moostjs/commit/2cc38f136bf9aed9e6c33a515dfee62b41d72f00))

## [0.5.1](https://github.com/moostjs/moostjs/compare/v0.5.0...v0.5.1) (2024-12-28)

### Features

- **vite:** add onEject callback ([31c5d9a](https://github.com/moostjs/moostjs/commit/31c5d9afc7d88b1609e848a2a69c7967c98534db))

# [0.5.0](https://github.com/moostjs/moostjs/compare/v0.4.23...v0.5.0) (2024-12-28)

### Features

- **vite:** add vite plugin ([78368be](https://github.com/moostjs/moostjs/commit/78368beef67272ca1ee5488f6992ca193bcdaba8))

## [0.4.23](https://github.com/moostjs/moostjs/compare/v0.4.22...v0.4.23) (2024-12-23)

## [0.4.22](https://github.com/moostjs/moostjs/compare/v0.4.21...v0.4.22) (2024-12-12)

## [0.4.21](https://github.com/moostjs/moostjs/compare/v0.4.20...v0.4.21) (2024-12-11)

## [0.4.20](https://github.com/moostjs/moostjs/compare/v0.4.19...v0.4.20) (2024-09-04)

### Features

- **otel:** add custom attrs support for spans/metrics ([a08d63a](https://github.com/moostjs/moostjs/commit/a08d63ac3b89cc29a17689d0de2a72684d72c65f))

## [0.4.19](https://github.com/moostjs/moostjs/compare/v0.4.18...v0.4.19) (2024-07-23)

## [0.4.18](https://github.com/moostjs/moostjs/compare/v0.4.17...v0.4.18) (2024-07-13)

### Bug Fixes

- **otel:** fix bug in withSpan fn ([b524c33](https://github.com/moostjs/moostjs/commit/b524c3357f5141dd2b26b2f6f45d7fd395b606fb))

## [0.4.17](https://github.com/moostjs/moostjs/compare/v0.4.16...v0.4.17) (2024-07-13)

### Features

- **otel:** set span error status when exception occured ([cc64128](https://github.com/moostjs/moostjs/commit/cc64128e07c37daa44e16ecac47a2fcc9587478f))

## [0.4.16](https://github.com/moostjs/moostjs/compare/v0.4.15...v0.4.16) (2024-07-13)

### Features

- **otel:** add withSpan utility fn ([4438d9d](https://github.com/moostjs/moostjs/commit/4438d9d6ee9846ec7790cecd97e59b5c29146a89))

## [0.4.15](https://github.com/moostjs/moostjs/compare/v0.4.14...v0.4.15) (2024-07-12)

### Bug Fixes

- **otel:** update name of not matched routes ([d9a4452](https://github.com/moostjs/moostjs/commit/d9a4452f6175f3cda61ec19854597c1e41346b6a))

## [0.4.14](https://github.com/moostjs/moostjs/compare/v0.4.13...v0.4.14) (2024-07-12)

### Bug Fixes

- **otel:** fix metrics ([022e6d1](https://github.com/moostjs/moostjs/commit/022e6d150e650ad6a1f9fe6832949693ee9dacdd))

## [0.4.13](https://github.com/moostjs/moostjs/compare/v0.4.12...v0.4.13) (2024-07-12)

### Bug Fixes

- **otel:** fix processing wf steps ([a4eb2c9](https://github.com/moostjs/moostjs/commit/a4eb2c99d1d5be0b7e338ef57ec4dbe61a56a788))

## [0.4.12](https://github.com/moostjs/moostjs/compare/v0.4.11...v0.4.12) (2024-07-12)

### Bug Fixes

- **otel:** fix metrix ([5a37edd](https://github.com/moostjs/moostjs/commit/5a37edd23759823df64c3c774a6e9b70ea0427d0))

## [0.4.11](https://github.com/moostjs/moostjs/compare/v0.4.10...v0.4.11) (2024-07-12)

### Bug Fixes

- **otel:** fix span filtering ([1688a58](https://github.com/moostjs/moostjs/commit/1688a580368f7d242fc87552f996eb76d7bfbd01))

## [0.4.10](https://github.com/moostjs/moostjs/compare/v0.4.9...v0.4.10) (2024-07-12)

### Bug Fixes

- process interceptors only when they have length ([eac9438](https://github.com/moostjs/moostjs/commit/eac943858b3c7493984a032ce7388c6fb7b9645d))

## [0.4.9](https://github.com/moostjs/moostjs/compare/v0.4.8...v0.4.9) (2024-07-12)

### Bug Fixes

- **otel:** fix accessing controller context ([9a0a765](https://github.com/moostjs/moostjs/commit/9a0a765448b050f052c2af5588c3c0377573f0b7))

## [0.4.8](https://github.com/moostjs/moostjs/compare/v0.4.7...v0.4.8) (2024-07-12)

### Bug Fixes

- remove routed context injection ([794f0e8](https://github.com/moostjs/moostjs/commit/794f0e8d277044a17fef272bf671ef3af2cd0f37))

### Features

- **otel:** support spans for interceptors ([e8bf6f0](https://github.com/moostjs/moostjs/commit/e8bf6f0e79e2599f1516dbc3c0b49b22cdf4e714))

## [0.4.7](https://github.com/moostjs/moostjs/compare/v0.4.6...v0.4.7) (2024-07-11)

### Features

- **otel:** add ignore span capabilities ([1a226bc](https://github.com/moostjs/moostjs/commit/1a226bc5c47deeba83ebbaab780c873d3c1eec3a))

## [0.4.6](https://github.com/moostjs/moostjs/compare/v0.4.5...v0.4.6) (2024-07-10)

### Bug Fixes

- **otel:** exclude init event from traces ([e4d039a](https://github.com/moostjs/moostjs/commit/e4d039a8ab2debfe000dda69bab545a5123d1003))

## [0.4.5](https://github.com/moostjs/moostjs/compare/v0.4.4...v0.4.5) (2024-07-10)

## [0.4.4](https://github.com/moostjs/moostjs/compare/v0.4.3...v0.4.4) (2024-07-10)

## [0.4.3](https://github.com/moostjs/moostjs/compare/v0.4.2...v0.4.3) (2024-07-10)

## [0.4.2](https://github.com/moostjs/moostjs/compare/v0.4.1...v0.4.2) (2024-07-10)

## [0.4.1](https://github.com/moostjs/moostjs/compare/v0.4.0...v0.4.1) (2024-07-10)

# [0.4.0](https://github.com/moostjs/moostjs/compare/v0.3.44...v0.4.0) (2024-07-10)

### Features

- **otel:** add otel support ([8810eea](https://github.com/moostjs/moostjs/commit/8810eea180b1322016908b4e70eb2eb204a8bce0))

## [0.3.44](https://github.com/moostjs/moostjs/compare/v0.3.43...v0.3.44) (2024-07-04)

### Features

- **swagger:** refactor swagger controller constructor ([f5b766d](https://github.com/moostjs/moostjs/commit/f5b766d98590c38b642f6fc1f8d9a8ceb58cc965))

## [0.3.43](https://github.com/moostjs/moostjs/compare/v0.3.42...v0.3.43) (2024-07-04)

### Features

- **swagger:** add title and descr to schema def ([43d2bdb](https://github.com/moostjs/moostjs/commit/43d2bdb9e7573a01aa702a3bb0c9bbc5bb9552a1))

## [0.3.42](https://github.com/moostjs/moostjs/compare/v0.3.41...v0.3.42) (2024-07-04)

### Features

- **swagger:** add swagger types example ([b1e6d87](https://github.com/moostjs/moostjs/commit/b1e6d8747b1cf22c6928e54ed2a27cc700ec1381))

## [0.3.41](https://github.com/moostjs/moostjs/compare/v0.3.40...v0.3.41) (2024-07-04)

## [0.3.40](https://github.com/moostjs/moostjs/compare/v0.3.39...v0.3.40) (2024-07-03)

### Features

- **swagger:** add params decorator ([8ea85d3](https://github.com/moostjs/moostjs/commit/8ea85d3e55dec0abadd8f745ee52d9b0d826a039))

## [0.3.39](https://github.com/moostjs/moostjs/compare/v0.3.37...v0.3.39) (2024-07-03)

### Bug Fixes

- **cli:** fix cliOptions ([f8b596c](https://github.com/moostjs/moostjs/commit/f8b596c3397345d11de3596d9f595cc0c8653103))

## [0.3.38](https://github.com/moostjs/moostjs/compare/v0.3.37...v0.3.38) (2024-04-16)

### Bug Fixes

- **cli:** fix cliOptions ([f8b596c](https://github.com/moostjs/moostjs/commit/f8b596c3397345d11de3596d9f595cc0c8653103))

## [0.3.37](https://github.com/moostjs/moostjs/compare/v0.3.36...v0.3.37) (2024-03-31)

## [0.3.36](https://github.com/moostjs/moostjs/compare/v0.3.35...v0.3.36) (2024-03-31)

## [0.3.35](https://github.com/moostjs/moostjs/compare/v0.3.34...v0.3.35) (2024-03-31)

## [0.3.34](https://github.com/moostjs/moostjs/compare/v0.3.33...v0.3.34) (2024-03-31)

## [0.3.33](https://github.com/moostjs/moostjs/compare/v0.3.32...v0.3.33) (2024-03-31)

### Features

- add setReplaceRegistry ([77df545](https://github.com/moostjs/moostjs/commit/77df545a0e3b6d470fec0348ae2493fd436a987a))

## [0.3.32](https://github.com/moostjs/moostjs/compare/v0.3.31...v0.3.32) (2024-03-31)

### Features

- add replace registry from infact ([074c4ec](https://github.com/moostjs/moostjs/commit/074c4ecee62be5e70c23f8a5181b172ef9dc27b5))

## [0.3.31](https://github.com/moostjs/moostjs/compare/v0.3.30...v0.3.31) (2024-03-27)

## [0.3.30](https://github.com/moostjs/moostjs/compare/v0.3.29...v0.3.30) (2024-03-26)

## [0.3.29](https://github.com/moostjs/moostjs/compare/v0.3.28...v0.3.29) (2024-03-26)

## [0.3.28](https://github.com/moostjs/moostjs/compare/v0.3.27...v0.3.28) (2024-03-23)

## [0.3.27](https://github.com/moostjs/moostjs/compare/v0.3.26...v0.3.27) (2024-03-23)

## [0.3.26](https://github.com/moostjs/moostjs/compare/v0.3.25...v0.3.26) (2024-03-22)

### Features

- create context when moost init ([217bef3](https://github.com/moostjs/moostjs/commit/217bef3cb19bf2005c6da0ae8b9b531e27d89a08))

## [0.3.25](https://github.com/moostjs/moostjs/compare/v0.3.24...v0.3.25) (2024-03-21)

## [0.3.24](https://github.com/moostjs/moostjs/compare/v0.3.23...v0.3.24) (2024-01-31)

## [0.3.23](https://github.com/moostjs/moostjs/compare/v0.3.22...v0.3.23) (2024-01-26)

## [0.3.22](https://github.com/moostjs/moostjs/compare/v0.3.21...v0.3.22) (2024-01-22)

## [0.3.21](https://github.com/moostjs/moostjs/compare/v0.3.20...v0.3.21) (2024-01-19)

## [0.3.20](https://github.com/moostjs/moostjs/compare/v0.3.19...v0.3.20) (2024-01-19)

## [0.3.19](https://github.com/moostjs/moostjs/compare/v0.3.18...v0.3.19) (2024-01-19)

### Features

- **wf:** add generic for inputRequired ([4aeba79](https://github.com/moostjs/moostjs/commit/4aeba79622374df8974722d3fcec4d4d69d1b0ae))

## [0.3.18](https://github.com/moostjs/moostjs/compare/v0.3.17...v0.3.18) (2024-01-18)

### Features

- **wf:** export useWfState for imports ([c818dd6](https://github.com/moostjs/moostjs/commit/c818dd6d2b0b486ce43417ab6b8f62f052680706))

## [0.3.17](https://github.com/moostjs/moostjs/compare/v0.3.16...v0.3.17) (2024-01-18)

## [0.3.16](https://github.com/moostjs/moostjs/compare/v0.3.15...v0.3.16) (2024-01-18)

## [0.3.15](https://github.com/moostjs/moostjs/compare/v0.3.14...v0.3.15) (2024-01-16)

### Features

- **wf:** update dep, move schemaId to state ([20ef66e](https://github.com/moostjs/moostjs/commit/20ef66ea55c5a5372b9aad7734fc1895b0922269))

## [0.3.14](https://github.com/moostjs/moostjs/compare/v0.3.13...v0.3.14) (2024-01-15)

### Bug Fixes

- **wf:** passing empty prefix when '/' ([bcfcd17](https://github.com/moostjs/moostjs/commit/bcfcd178acb835d68af498053a6800b596e95881))

## [0.3.13](https://github.com/moostjs/moostjs/compare/v0.3.12...v0.3.13) (2024-01-15)

### Features

- **wf:** add prefixed flows ([1b8f9d0](https://github.com/moostjs/moostjs/commit/1b8f9d0efbbcf13430d230ff3af45081454e41e4))

## [0.3.12](https://github.com/moostjs/moostjs/compare/v0.3.10...v0.3.12) (2023-12-16)

## [0.3.11](https://github.com/moostjs/moostjs/compare/v0.3.10...v0.3.11) (2023-12-14)

## [0.3.10](https://github.com/moostjs/moostjs/compare/v0.3.9...v0.3.10) (2023-11-23)

## [0.3.9](https://github.com/moostjs/moostjs/compare/v0.3.8...v0.3.9) (2023-11-23)

### Bug Fixes

- **zod:** fix SuperRefine decorator ([e6118b6](https://github.com/moostjs/moostjs/commit/e6118b661c1213f7ebbc9e9f033c7ca4d8b4c469))

## [0.3.8](https://github.com/moostjs/moostjs/compare/v0.3.7...v0.3.8) (2023-10-06)

## [0.3.7](https://github.com/moostjs/moostjs/compare/v0.3.6...v0.3.7) (2023-10-03)

## [0.3.6](https://github.com/moostjs/moostjs/compare/v0.3.5...v0.3.6) (2023-10-02)

## [0.3.5](https://github.com/moostjs/moostjs/compare/v0.3.4...v0.3.5) (2023-10-02)

### Features

- **wf:** add spy functions ([8516825](https://github.com/moostjs/moostjs/commit/8516825304b0cb0dc04a7b754377eadc5f20830f))

## [0.3.4](https://github.com/moostjs/moostjs/compare/v0.3.3...v0.3.4) (2023-10-01)

### Bug Fixes

- **event-http:** set header for errors ([c66c1b3](https://github.com/moostjs/moostjs/commit/c66c1b33b04bb3bf9be0db54dcb6d25c73b4bac9))

## [0.3.3](https://github.com/moostjs/moostjs/compare/v0.3.2...v0.3.3) (2023-09-30)

## [0.3.2](https://github.com/moostjs/moostjs/compare/v0.3.1...v0.3.2) (2023-09-29)

### Bug Fixes

- minor fixes ([3790cdd](https://github.com/moostjs/moostjs/commit/3790cddb4080c6c111edc8df8cb80cbed92fa5c0))
- WfInput resolver ([eaab9d6](https://github.com/moostjs/moostjs/commit/eaab9d64e19530491021e847b6ea28b6e8d26a64))

## [0.3.1](https://github.com/moostjs/moostjs/compare/v0.3.0...v0.3.1) (2023-07-31)

### Bug Fixes

- **cli:** remove console.log ([1bfe26a](https://github.com/moostjs/moostjs/commit/1bfe26ae86cbc7e2f9269ece76f780162b303d27))
- **create-moost:** fix esbuild template ([364848a](https://github.com/moostjs/moostjs/commit/364848a5767e6614a959dce7ceb764f9372e1124))

# [0.3.0](https://github.com/moostjs/moostjs/compare/v0.2.36...v0.3.0) (2023-07-31)

### Bug Fixes

- **cli:** improve support for boolean options ([e2e4087](https://github.com/moostjs/moostjs/commit/e2e4087243531f60f32aeb61890443a32632d76d))

## [0.2.36](https://github.com/moostjs/moostjs/compare/v0.2.35...v0.2.36) (2023-07-28)

### Bug Fixes

- **wf:** postpone flows registration ([65fa16d](https://github.com/moostjs/moostjs/commit/65fa16d570a19c13afb3baa3edea7ce24d801878))

## [0.2.35](https://github.com/moostjs/moostjs/compare/v0.2.34...v0.2.35) (2023-07-28)

### Bug Fixes

- set handler type WF_FLOW for WFlow ([79a50f8](https://github.com/moostjs/moostjs/commit/79a50f8e2cbbfae50d88ac675a685e2052cd7c2d))

## [0.2.34](https://github.com/moostjs/moostjs/compare/v0.2.33...v0.2.34) (2023-07-28)

### Features

- add event-wf ([6a9d862](https://github.com/moostjs/moostjs/commit/6a9d862f59e962c4337b97ccf632543a85fb7737))
- **swagger:** add support for body schemas ([64181f9](https://github.com/moostjs/moostjs/commit/64181f9b04aed870a46251342fc98a8395f8135d))
- **swagger:** get schemas from zod ([445410d](https://github.com/moostjs/moostjs/commit/445410dee98f9ae4a224d26e63ba9ad97b7e6dd8))
- **zod:** add strict on objects ([959b9e6](https://github.com/moostjs/moostjs/commit/959b9e692ca74b360b632170e23f7b7826076c2e))
- **zod:** improve arrays/optionals/defaults ([84cd0df](https://github.com/moostjs/moostjs/commit/84cd0df31c22cf599a45131a110080ce85d363db))

## [0.2.33](https://github.com/moostjs/moostjs/compare/v0.2.32...v0.2.33) (2023-05-29)

### Bug Fixes

- **create-moost:** add templates ([61a3958](https://github.com/moostjs/moostjs/commit/61a3958bd0c223f7b2ce2da6213267afab635c7a))

## [0.2.32](https://github.com/moostjs/moostjs/compare/v0.2.31...v0.2.32) (2023-05-29)

### Features

- **create-moost:** add app initializer ([cc46517](https://github.com/moostjs/moostjs/commit/cc465173bb4c925aab2767d5e8235f67903c822b))

## [0.2.31](https://github.com/moostjs/moostjs/compare/v0.2.30...v0.2.31) (2023-05-25)

## [0.2.30](https://github.com/moostjs/moostjs/compare/v0.2.29...v0.2.30) (2023-05-24)

### Bug Fixes

- **event-cli:** update to wooks 0.3.1 ([0b5d208](https://github.com/moostjs/moostjs/commit/0b5d208df336114c9e0f7599be23345c36be1a47))

## [0.2.29](https://github.com/moostjs/moostjs/compare/v0.2.28...v0.2.29) (2023-05-18)

### Features

- **event-cli:** add global options and aliases ([d9d81ee](https://github.com/moostjs/moostjs/commit/d9d81ee2eb63f03a395eef18c04e076876e08f0a))

## [0.2.28](https://github.com/moostjs/moostjs/compare/v0.2.27...v0.2.28) (2023-05-18)

### Features

- **event-cli:** add cliHelp, add cliHelp interceptor ([a0e4aec](https://github.com/moostjs/moostjs/commit/a0e4aec87c0c488b0677d315e15636a896a2fcbd))

## [0.2.27](https://github.com/moostjs/moostjs/compare/v0.2.26...v0.2.27) (2023-04-19)

### Features

- add controller context composables ([3908ff6](https://github.com/moostjs/moostjs/commit/3908ff6f119480409c3406a26702d63e2480bb89))

## [0.2.26](https://github.com/moostjs/moostjs/compare/v0.2.25...v0.2.26) (2023-04-19)

### Bug Fixes

- remove trace from event-http ([c0a719e](https://github.com/moostjs/moostjs/commit/c0a719e729d2ae5e6410c3611af3a7a52fdb90fe))
- remove trace from event-http ([edf7d3f](https://github.com/moostjs/moostjs/commit/edf7d3f64d2fd1b0a34eac5b4ebd544e361a1f80))

## [0.2.25](https://github.com/moostjs/moostjs/compare/v0.2.24...v0.2.25) (2023-04-12)

### Bug Fixes

- move args to main fn scope ([6c201c9](https://github.com/moostjs/moostjs/commit/6c201c9df8b7389e9c055540684ed1ca8c0f5338))
- process after interceptors when failed on init ([cab78d4](https://github.com/moostjs/moostjs/commit/cab78d4afcbd5ca886368883a97d2936695b06e2))

## [0.2.24](https://github.com/moostjs/moostjs/compare/v0.2.23...v0.2.24) (2023-04-12)

### Features

- add more trace logs to http-adapter ([bec5d23](https://github.com/moostjs/moostjs/commit/bec5d23abbc801608c78300a9008023da985e4d8))

## [0.2.23](https://github.com/moostjs/moostjs/compare/v0.2.22...v0.2.23) (2023-04-12)

## [0.2.22](https://github.com/moostjs/moostjs/compare/v0.2.21...v0.2.22) (2023-04-11)

## [0.2.21](https://github.com/moostjs/moostjs/compare/v0.2.20...v0.2.21) (2023-04-11)

### Bug Fixes

- rename InjectEventLogger ([1090344](https://github.com/moostjs/moostjs/commit/10903447c29704b02b3c997aff97385207d85bfa))

## [0.2.20](https://github.com/moostjs/moostjs/compare/v0.2.19...v0.2.20) (2023-04-11)

### Features

- switch to prostojs logger ([1305ba4](https://github.com/moostjs/moostjs/commit/1305ba43e6f98dadbcbd90a3ec3197f659b90da6))

## [0.2.19](https://github.com/moostjs/moostjs/compare/v0.2.18...v0.2.19) (2023-04-06)

### Features

- add ConstFactory decorator and new infact ver ([9b6e9f1](https://github.com/moostjs/moostjs/commit/9b6e9f10fc59806e0b984a1a8381d95cb9468788))

## [0.2.18](https://github.com/moostjs/moostjs/compare/v0.2.16...v0.2.18) (2023-02-06)

### Bug Fixes

- **http:** restore ctx before interceptor:after ([8d163fe](https://github.com/moostjs/moostjs/commit/8d163fea5547816c2fc1889899ad128392e02da6))
- **http:** return error when cought on interceptors init ([ef00ebd](https://github.com/moostjs/moostjs/commit/ef00ebda557679a1be60fd3387f31d40fc369349))

## [0.2.17](https://github.com/moostjs/moostjs/compare/v0.2.16...v0.2.17) (2023-01-24)

### Bug Fixes

- **http:** return error when cought on interceptors init ([ef00ebd](https://github.com/moostjs/moostjs/commit/ef00ebda557679a1be60fd3387f31d40fc369349))

## [0.2.16](https://github.com/moostjs/moostjs/compare/v0.2.15...v0.2.16) (2023-01-21)

## [0.2.15](https://github.com/moostjs/moostjs/compare/v0.2.14...v0.2.15) (2023-01-21)

### Features

- **http:** add http server to provide registry ([f429ebe](https://github.com/moostjs/moostjs/commit/f429ebebb98bbe8d66fca8e838ace8b93ad30487))

## [0.2.14](https://github.com/moostjs/moostjs/compare/v0.2.13...v0.2.14) (2023-01-19)

### Bug Fixes

- adopt new infact and mate versions ([5f9fd95](https://github.com/moostjs/moostjs/commit/5f9fd957b8a531e9568934ea2bb6fea54dfc14f2))

### Features

- **inheritance:** add meta inheritance support ([0b5368a](https://github.com/moostjs/moostjs/commit/0b5368a912ec0e9ba314b2cc60c5ff6883b7eac9))

## [0.2.13](https://github.com/moostjs/moostjs/compare/v0.2.12...v0.2.13) (2023-01-18)

### Features

- **cli:** better logging ([1d2fd07](https://github.com/moostjs/moostjs/commit/1d2fd0775ef17c5e60b2c8beb1fb03e844a35f77))

## [0.2.12](https://github.com/moostjs/moostjs/compare/v0.2.11...v0.2.12) (2023-01-18)

### Bug Fixes

- silent mode ([1a01c1d](https://github.com/moostjs/moostjs/commit/1a01c1deaa4e0a4e8e4a3311d4e742cda62ab469))

## [0.2.11](https://github.com/moostjs/moostjs/compare/v0.2.10...v0.2.11) (2023-01-17)

### Features

- **pipes:** adjust validation pipe ([9254cce](https://github.com/moostjs/moostjs/commit/9254cce3923e15d8212e0b8ee49cb040ce64ba1d))

## [0.2.10](https://github.com/moostjs/moostjs/compare/v0.2.9...v0.2.10) (2023-01-17)

### Features

- add resolvers to instance props ([b2af823](https://github.com/moostjs/moostjs/commit/b2af823d1479dcc11868e3cd6ab3f9507e875876))

## [0.2.9](https://github.com/moostjs/moostjs/compare/v0.2.8...v0.2.9) (2023-01-16)

## [0.2.8](https://github.com/moostjs/moostjs/compare/v0.2.7...v0.2.8) (2023-01-15)

### Bug Fixes

- **types:** adjust api extractor ([748b75d](https://github.com/moostjs/moostjs/commit/748b75d3e9270753fd33daf6ac2d58b46eb79681))

## [0.2.7](https://github.com/moostjs/moostjs/compare/v0.2.6...v0.2.7) (2023-01-15)

### Bug Fixes

- **cli:** add external dependencies ([8b35cf8](https://github.com/moostjs/moostjs/commit/8b35cf8b559a7b78386a64b9f65a019845984c8e))

## [0.2.6](https://github.com/moostjs/moostjs/compare/v0.2.5...v0.2.6) (2023-01-14)

### Features

- **http:** add SetHeader and SetCookie ([21e8bff](https://github.com/moostjs/moostjs/commit/21e8bff2813b5bf498400699e18c176a51c9b09b))

## [0.2.5](https://github.com/moostjs/moostjs/compare/v0.2.4...v0.2.5) (2023-01-14)

### Features

- expose infact publicly ([1ea2461](https://github.com/moostjs/moostjs/commit/1ea2461d4134b1f1ae39953ea22d6119a6b113f0))

## [0.2.4](https://github.com/moostjs/moostjs/compare/v0.2.3...v0.2.4) (2023-01-09)

### Features

- provide wooks http instance ([1af44cd](https://github.com/moostjs/moostjs/commit/1af44cd40e04fb41cb8a77560609ee7fe899155d))

## [0.2.3](https://github.com/moostjs/moostjs/compare/v0.2.2...v0.2.3) (2023-01-06)

## [0.2.2](https://github.com/moostjs/moostjs/compare/v0.2.1...v0.2.2) (2022-12-23)

## [0.2.1](https://github.com/moostjs/moostjs/compare/v0.2.0...v0.2.1) (2022-12-23)

## [0.2.1](https://github.com/moostjs/moostjs/compare/v0.2.0...v0.2.1) (2022-12-23)

# 0.2.0 (2022-12-23)

### Features

- add adapter ([ee736d2](https://github.com/moostjs/moostjs/commit/ee736d2387c9257f21a8289139919e7b03f7d7ea))
- **cli:** wooksjs event-cli adapter ([3cffaea](https://github.com/moostjs/moostjs/commit/3cffaea94cf907c1f7ca64eab6bde45fc540d52d))
