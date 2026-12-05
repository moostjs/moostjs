<script setup>
// Source data (generated 2026-12-05):
//   https://raw.githubusercontent.com/prostojs/router-benchmark/refs/heads/main/packages/moost-benchmark/results/results.json
//   https://raw.githubusercontent.com/prostojs/router-benchmark/refs/heads/main/packages/moost-benchmark/results/results-db.json
// summary / summaryWithDb = summary[framework].mixRps (traffic-mix req/s, weighted harmonic mean);
// per-test groups = perTest[test].frameworks[framework].medianRps

const summary = {
  'Fastify (no DI)': 126132,
  'Wooks (no DI)': 125775,
  'Moost': 109510,
  'NestJS (Fastify)': 85491,
  'Express (no DI)': 65806,
  'NestJS (Express)': 53532,
}

const publicRoutes = {
  'Short static': {
    'Moost': 204988,
    'NestJS (Fastify)': 199271,
    'NestJS (Express)': 106788,
  },
  'Login (set-cookie)': {
    'Moost': 97096,
    'NestJS (Fastify)': 109432,
    'NestJS (Express)': 63956,
  },
  'Wildcard + cache': {
    'Moost': 165932,
    'NestJS (Fastify)': 188967,
    'NestJS (Express)': 96728,
  },
  'Wildcard deep': {
    'Moost': 160986,
    'NestJS (Fastify)': 187848,
    'NestJS (Express)': 92419,
  },
}

const headerAuthRoutes = {
  'Header-auth static': {
    'Moost': 174561,
    'NestJS (Fastify)': 183841,
    'NestJS (Express)': 98634,
  },
  'Header-auth param': {
    'Moost': 160255,
    'NestJS (Fastify)': 181377,
    'NestJS (Express)': 96146,
  },
  'Header-auth long static + cache': {
    'Moost': 156480,
    'NestJS (Fastify)': 176160,
    'NestJS (Express)': 94104,
  },
  'Header-auth POST small body': {
    'Moost': 96376,
    'NestJS (Fastify)': 107726,
    'NestJS (Express)': 60899,
  },
  'Header-auth FAIL (401)': {
    'Moost': 118022,
    'NestJS (Fastify)': 113873,
    'NestJS (Express)': 69560,
  },
}

const cookieAuthRoutes = {
  'Cookie-auth param+suffix': {
    'Moost': 152053,
    'NestJS (Fastify)': 137696,
    'NestJS (Express)': 68573,
  },
  'Cookie-auth two params': {
    'Moost': 151848,
    'NestJS (Fastify)': 131994,
    'NestJS (Express)': 67094,
  },
  'Cookie-auth four params': {
    'Moost': 148136,
    'NestJS (Fastify)': 136025,
    'NestJS (Express)': 64530,
  },
  'Cookie-auth POST small body': {
    'Moost': 87202,
    'NestJS (Fastify)': 90118,
    'NestJS (Express)': 43550,
  },
  'Cookie-auth PUT small body': {
    'Moost': 84360,
    'NestJS (Fastify)': 89613,
    'NestJS (Express)': 43930,
  },
  'Cookie-auth POST large body': {
    'Moost': 14740,
    'NestJS (Fastify)': 13709,
    'NestJS (Express)': 13566,
  },
  'Cookie-auth FAIL (401)': {
    'Moost': 113246,
    'NestJS (Fastify)': 111129,
    'NestJS (Express)': 65927,
  },
}

const errorRoutes = {
  '404 short': {
    'Moost': 168876,
    'NestJS (Fastify)': 157994,
    'NestJS (Express)': 76063,
  },
  '404 deep': {
    'Moost': 160099,
    'NestJS (Fastify)': 149321,
    'NestJS (Express)': 75608,
  },
  'POST large body + bad header-auth': {
    'Moost': 64306,
    'NestJS (Fastify)': 13532,
    'NestJS (Express)': 13731,
  },
  'POST large body + bad cookie-auth': {
    'Moost': 62656,
    'NestJS (Fastify)': 13382,
    'NestJS (Express)': 13638,
  },
}

const summaryWithDb = {
  'Moost': 81423,
  'NestJS (Fastify)': 70001,
  'NestJS (Express)': 47586,
}

</script>

# Benchmarks: Moost vs NestJS

This isn't a hello-world benchmark. It tests the **full HTTP lifecycle** — routing, header parsing, cookie jars with ~20 cookies, authentication, body parsing, and response serialization — through each framework's decorator-based DI layer.

Moost and NestJS share the same programming model (decorators, DI, controllers), but Moost is built on [Wooks](https://wooks.moost.org) instead of Express or Fastify. The question: **how much does the DI framework itself cost?**

::: details Benchmark setup and methodology
**Source code:** [prostojs/router-benchmark](https://github.com/prostojs/router-benchmark)

| Framework | HTTP Layer | Router | DI System |
|---|---|---|---|
| **Moost** | Wooks (@wooksjs/event-http) | @prostojs/router | @prostojs/infact (DI container) + @prostojs/mate (metadata) |
| **NestJS (Fastify)** | Fastify | find-my-way | @nestjs/core DI container |
| **NestJS (Express)** | Express | Express router | @nestjs/core DI container |

Both frameworks use TypeScript decorators evaluated at runtime with `emitDecoratorMetadata`; the servers are compiled ahead of time and run as plain `node`, each in its own process. The same run also measures Wooks, Fastify and Express without a DI layer, so the DI cost is computed from one consistent measurement.

Load is generated with **autocannon** (100 connections, pipelining 10) across **20 test scenarios** modeling a project management SaaS API with 22 routes. A pre-flight check verifies that every server returns the same responses. The headline number is the **traffic-mix throughput** (weighted harmonic mean of the per-test results) with these weights: cookie-auth reads 42%, cookie-auth writes 18%, header-auth API calls 16%, public/static 10%, auth failures 5%, 404s 5%, bot/scanner traffic 4%.

Moost rejects unauthorized requests before parsing the body. NestJS parses the body before its guards run, which is its default behaviour and is not worked around.

Indicative estimate on a laptop, run on 2026-12-05: Apple M4 MacBook Air (fanless), Node.js 26.14. Main run (with the no-DI baselines): 3 rounds of 1 s warmup + 2 s measured per test. DB run: 3 rounds, 1 s measured per test.
:::

## How Much Does DI Cost?

Each DI framework compared with its own HTTP layer, measured in the same run (traffic-mix req/s):

| DI framework | HTTP layer alone | With DI | DI-layer cost |
|---|---:|---:|---:|
| Moost | Wooks: 125,775 | 109,510 | **12.9%** |
| NestJS (Fastify) | Fastify: 126,132 | 85,491 | **32.2%** |
| NestJS (Express) | Express: 65,806 | 53,532 | **18.7%** |

A large part of NestJS's cost comes from the two bot/scanner tests (large POST body with bad credentials, 4% of traffic), because NestJS parses the body before its guards reject the request. Without those two tests the DI-layer cost is 13.0% for Moost, 14.5% for NestJS on Fastify and 7.9% for NestJS on Express.

For the underlying layer benchmarks, see [Wooks HTTP](https://wooks.moost.org/benchmarks/wooks-http) and [Router](https://wooks.moost.org/benchmarks/router).

## Overall Throughput

<ClientOnly>
  <BenchmarkBars :data="summary" title="Traffic-mix throughput (req/s)" />
</ClientOnly>

Across all 20 scenarios, Moost is **1.28x** ahead of NestJS on Fastify and **2.0x** ahead of NestJS on Express. Plain Wooks and plain Fastify (no DI) are both 1.15x ahead of Moost.

## Public & Static Routes

<ClientOnly>
  <BenchmarkChart :data="publicRoutes" mode="stacked" unit="req/s" title="Public & static routes (req/s)" />
</ClientOnly>

Moost is 3% ahead of NestJS (Fastify) on the short static route. NestJS (Fastify) is 14–17% ahead on the wildcard routes and 13% ahead on **login with set-cookie**.

## Header-Auth API Routes

<ClientOnly>
  <BenchmarkChart :data="headerAuthRoutes" mode="stacked" unit="req/s" title="Header-auth API routes (req/s)" />
</ClientOnly>

On the GET routes with Bearer token auth NestJS (Fastify) is ahead of Moost: by 5% on the static route and 13% on the param and long static routes. The other two tests:
- Moost handles **auth failures (401)** 4% faster than NestJS (Fastify)
- NestJS (Fastify) handles the **small POST body** 12% faster

## Cookie-Auth Browser Routes

<ClientOnly>
  <BenchmarkChart :data="cookieAuthRoutes" mode="stacked" unit="req/s" title="Cookie-auth browser routes (req/s)" />
</ClientOnly>

On the cookie-authenticated GET routes Moost is **9–15% faster** than NestJS (Fastify); on the small POST/PUT bodies NestJS (Fastify) is 3–6% faster. Wooks parses cookies **lazily**, only when the handler reads one; the NestJS servers use `@fastify/cookie` / `cookie-parser`, which parse the cookie header on every request.

On the **large (~25 KB) JSON body**, Moost is the fastest of the three (14,740 req/s vs 13,709 for NestJS (Fastify) and 13,566 for NestJS (Express)).

## Error Responses & Edge Cases

<ClientOnly>
  <BenchmarkChart :data="errorRoutes" mode="stacked" unit="req/s" title="Error responses & edge cases (req/s)" />
</ClientOnly>

- **404 responses** — Moost is 7% faster than NestJS (Fastify) (160–169k vs 149–158k req/s) and more than 2x faster than NestJS (Express); it is 12–13% below plain Wooks.
- **Large body with bad auth** — Moost is about **4.7x faster** (63–64k vs about 13.5k req/s), because Moost rejects the request before parsing the body while NestJS parses the full body before the guard runs.

## Where Each Framework Is Faster

**Moost is faster when:**
- Requests carry lots of cookies and the handler reads few of them
- Requests fail early (404s, and by 2–4% on auth failures)
- Large request bodies arrive with bad credentials
- Requests carry a large JSON body

**NestJS (Fastify) is faster when:**
- Responses set cookies (login)
- Serving wildcard routes and the header-auth GET routes
- Parsing small JSON bodies (the header-auth POST and the cookie-auth POST/PUT)

## With Real Database Calls

In practice, your handlers do more than parse headers — they talk to databases. With a simulated Redis call (one network round-trip to a local Redis server) in every authenticated handler:

<ClientOnly>
  <BenchmarkBars :data="summaryWithDb" title="Throughput with simulated Redis calls (req/s)" />
</ClientOnly>

With I/O in the mix, Moost's lead over NestJS (Fastify) narrows from 1.28x to **1.16x**, and that lead comes from the bot/scanner tests. Without them NestJS (Fastify) is slightly ahead (about 85k vs 82k req/s). Per category, with the DB call: NestJS (Fastify) is 3–8% faster on the cookie-auth reads and 14–19% faster on the header-auth GET routes, the cookie-auth small POST/PUT are level, and Moost is 7% faster on auth failures and 3–8% faster on 404s.

::: info The bottom line
All three options handle tens of thousands of requests per second on a single process. Choose your framework for **developer experience and architecture**, and measure your own workload if speed matters. The real question is whether you prefer Moost's composable approach or NestJS's module system.
:::

## Why Moost

- **Familiar patterns** — same decorators and DI as NestJS, without the module boilerplate (`@Module()`, `providers` arrays, `forRoot()`)
- **Lower DI-layer cost** — 12.9% on top of Wooks in this benchmark, versus 32.2% for NestJS on top of Fastify and 18.7% on top of Express
- **Built on Wooks** — lazy evaluation, typed context, composable functions
- **One architecture for everything** — HTTP, CLI, WebSocket, and Workflows
- **Feature-rich router** — regex constraints, multiple wildcards, optional params, case-insensitive matching via [@prostojs/router](https://github.com/prostojs/router)

See also: [Router benchmark](https://wooks.moost.org/benchmarks/router) | [Wooks HTTP benchmark](https://wooks.moost.org/benchmarks/wooks-http)

---

<small>

**Source:** [prostojs/router-benchmark](https://github.com/prostojs/router-benchmark) | **Date:** 2026-12-05 | **Method:** autocannon, 100 connections, pipelining 10, 1 s warmup + 2 s measured per test, 3 rounds (DB run: 1 s measured, 3 rounds), 20 scenarios, traffic-mix = weighted harmonic mean | **Machine:** Apple M4 MacBook Air (fanless), Node.js 26.14 — indicative estimate on a laptop

</small>
