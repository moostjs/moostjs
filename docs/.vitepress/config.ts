import { defineConfig, DefaultTheme } from 'vitepress'
import { llmstxtPlugin } from 'vitepress-plugin-llmstxt'
import { atscriptGrammar } from './theme/atscript-grammar'
// import { configRu } from './config.ru'

const ogDescription = 'Moost — TypeScript framework with NestJS-style controllers, DI, pipes, and interceptors, without module ceremony. HTTP, WebSocket, CLI, and workflows.'
const ogImage = 'https://moost.org/og-moost.png'
const twitterImage = 'https://moost.org/moostjs-small.png'
const ogTitle = 'Moost'

// netlify envs
// const deployURL = process.env.DEPLOY_PRIME_URL || ''
// const commitRef = process.env.COMMIT_REF?.slice(0, 8) || 'dev'

export default defineConfig({
    cleanUrls: true,
    sitemap: { hostname: 'https://moost.org' },
    // One address per page for search engines: the same as in the sitemap.
    transformHead: ({ pageData }) => {
        if (pageData.isNotFound) return []
        const path = pageData.relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '')
        const url = `https://moost.org/${path}`
        return [
            ['link', { rel: 'canonical', href: url }],
            ['meta', { property: 'og:url', content: url }],
            ['meta', { property: 'og:title', content: pageData.title || ogTitle }],
            ['meta', { property: 'og:description', content: pageData.description || ogDescription }],
        ]
    },

    lang: 'en-US',
    title: ' ',
    description: 'TypeScript framework with NestJS-style controllers, DI, pipes, and interceptors, without module ceremony.',

    ignoreDeadLinks: 'localhostLinks',

    titleTemplate: ':title | Moost',

    vite: {
        plugins: [llmstxtPlugin({
            hostname: 'moost.org',
        })],
    },

    // locales: {
    //     root: {
    //         label: 'English',
    //         lang: 'en',
    //         link: '/',
    //     },
    //     ru: {
    //         label: 'Russian',
    //         lang: 'ru', // optional, will be added  as `lang` attribute on `html` tag
    //         link: '/ru/', // default /ru/ -- shows on navbar translations menu, can be external
    //         ...configRu,
    //     }
    // },

    head: [
        ['link', { rel: 'icon', type: 'image/svg+xml', href: '/logo.svg' }],
        ['meta', { property: 'og:type', content: 'website' }],
        ['meta', { property: 'og:image', content: ogImage }],
        ['meta', { name: 'twitter:card', content: 'summary' }],
        ['meta', { name: 'twitter:site', content: '@MAVrik7' }],
        ['meta', { name: 'twitter:image', content: twitterImage }],
        ['meta', { name: 'theme-color', content: '#3d61be' }],
        ['script', { async: '', src: 'https://scripts.simpleanalyticscdn.com/latest.js' }],
    ],

    markdown: {
        languages: [atscriptGrammar as any],
    },

    themeConfig: {
        logo: '/moost-full-logo.svg', //'/logo.svg',

        search: {
            provider: 'local'
        },

        editLink: {
            pattern: 'https://github.com/moostjs/moostjs/edit/main/docs/:path',
            text: 'Suggest changes to this page',
        },

        socialLinks: [
            // { icon: 'twitter', link: 'https://twitter.com/moostjs' },
            //   { icon: 'discord', link: 'https://chat.moostjs.dev' },
            { icon: 'github', link: 'https://github.com/moostjs/moostjs' },
        ],

        footer: {
            message: `Released under the MIT License.`,
            copyright: 'Copyright © 2023-present Artem Maltsev',
        },

        nav: [
            { text: 'About Moost', link: '/moost/what', activeMatch: '/moost/' },
            {
                text: 'Adapters',
                items: [
                    { text: 'Web App', link: '/webapp/' },
                    { text: 'WebSocket', link: '/wsapp/' },
                    { text: 'CLI App', link: '/cliapp/' },
                    { text: 'Workflows', link: '/wf/' },
                ],
            },
            {
                text: 'Modules',
                items: [
                    { text: 'Swagger', link: '/swagger/' },
                    { text: 'Validation', link: '/validation/' },
                    { text: 'OpenTelemetry', link: '/otel/' },
                ],
            },
            {
                text: 'Ecosystem',
                items: [
                    { text: 'Aooth (Auth + RBAC)', link: 'https://aooth.moost.org' },
                    { text: 'Wooks', link: 'https://wooks.moost.org' },
                    { text: 'Atscript', link: 'https://atscript.dev' },
                    { text: 'Atscript DB', link: 'https://db.atscript.dev' },
                    { text: 'Atscript UI', link: 'https://ui.atscript.dev' },
                    { text: 'Atscript Java', link: 'https://java.atscript.dev' },
                    { text: 'Atscript OData', link: 'https://odata.atscript.dev' },
                ],
            },
            // { text: 'Config', link: '/config/', activeMatch: '/config/' },
            // { text: 'Plugins', link: '/plugins/', activeMatch: '/plugins/' },
            {
                text: 'Resources',
                items: [
                    { text: 'Team', link: '/team' },
                    {
                        items: [
                            // {
                            //     text: 'Twitter',
                            //     link: 'https://twitter.com/moostjs',
                            // },
                            //   {
                            //     text: 'Discord Chat',
                            //     link: 'https://chat.moostjs.dev',
                            //   },
                            //   {
                            //     text: 'DEV Community',
                            //     link: 'https://dev.to/t/moostjs',
                            //   },
                            {
                                text: 'Changelog',
                                link: 'https://github.com/moostjs/moostjs/blob/main/CHANGELOG.md',
                            },
                        ],
                    },
                ],
            },
            //   {
            //     text: 'Version',
            //     items: versionLinks,
            //   },
        ],

        sidebar: {
            '/wf/': [
                { text: 'Overview', link: '/wf/overview' },
                { text: 'Getting Started', link: '/wf/' },
                {
                    text: 'Building Workflows',
                    collapsed: false,
                    items: [
                        { text: 'Steps', link: '/wf/steps' },
                        { text: 'Schemas & Flow Control', link: '/wf/schemas' },
                        { text: 'Context & State', link: '/wf/context' },
                        { text: 'Pause & Resume', link: '/wf/pause-resume' },
                        { text: 'Outlets', link: '/wf/outlets' },
                    ],
                },
                {
                    text: 'Operations',
                    collapsed: false,
                    items: [
                        { text: 'Error Handling', link: '/wf/errors' },
                        { text: 'Spies & Observability', link: '/wf/spies' },
                        { text: 'Integration', link: '/wf/integration' },
                        { text: 'API Reference', link: '/wf/api' },
                    ],
                },
            ],
            '/validation/': [
                {
                    text: 'Validation in Moost',
                    link: '/validation/'
                },
                {
                    text: 'Validation API Ref',
                    link: '/validation/api'
                },
            ],
            '/swagger/': [
                { text: 'Overview', link: '/swagger/' },
                { text: 'Configuration', link: '/swagger/configuration' },
                {
                    text: 'Describing Your API',
                    collapsed: false,
                    items: [
                        { text: 'Operations', link: '/swagger/operations' },
                        { text: 'Responses', link: '/swagger/responses' },
                        { text: 'Request Body', link: '/swagger/request-body' },
                        { text: 'Parameters', link: '/swagger/parameters' },
                        { text: 'Schemas & Types', link: '/swagger/schemas' },
                    ],
                },
                {
                    text: 'Extras',
                    collapsed: false,
                    items: [
                        { text: 'Security', link: '/swagger/security' },
                        { text: 'Links & Callbacks', link: '/swagger/links-callbacks' },
                        { text: 'Serving the UI', link: '/swagger/serving-ui' },
                    ],
                },
            ],
            '/otel/': [
                {
                    text: '@moostjs/otel',
                    items: [
                        { text: 'Overview', link: '/otel/' },
                        { text: 'Setup & Configuration', link: '/otel/setup' },
                        { text: 'Automatic Spans', link: '/otel/spans' },
                        { text: 'Composables', link: '/otel/composables' },
                        { text: 'Metrics', link: '/otel/metrics' },
                    ],
                },
            ],
            '/moost/': [
                {
                    text: 'Moost',
                    items: [
                        {
                            text: 'What is Moost',
                            link: '/moost/what',
                        },
                        {
                            text: 'Why Moost over NestJS',
                            link: '/moost/why',
                        },
                        {
                            text: 'Moost Flavors',
                            link: '/moost/',
                        },
                    ],
                },
                {
                    text: 'Dependency Injection',
                    collapsed: false,
                    items: [{
                        text: 'Introduction to DI',
                        link: '/moost/di/',
                    }, {
                            text: 'Dependencies Substitution',
                            link: '/moost/di/provide-inject',
                        }, {
                            text: 'Circular Dependencies',
                            link: '/moost/di/circular',
                        }, {
                            text: 'Functional Instantiation',
                            link: '/moost/di/functional',
                        }],
                },
                {
                    text: 'Handling Events',
                    collapsed: false,
                    items: [
                        {
                            text: 'Event Lifecycle',
                            link: '/moost/event-lifecycle',
                        },
                        {
                            text: 'Controllers',
                            link: '/moost/controllers',
                        },
                        {
                            text: 'Subclassing Controllers',
                            link: '/moost/subclassing',
                        },
                        {
                            text: 'Application Init',
                            link: '/moost/app-init',
                        },
                        {
                            text: 'Application Dispose',
                            link: '/moost/app-dispose',
                        },
                        {
                            text: 'Interceptors',
                            link: '/moost/interceptors',
                        },
                        {
                            text: 'Pipelines',
                            collapsed: false,
                            items: [{
                                text: 'Introduction to Pipelines',
                                link: '/moost/pipes/',
                            },{
                                text: 'Resolve Pipe',
                                link: '/moost/pipes/resolve',
                            },{
                                text: 'Validation Pipe',
                                link: '/moost/pipes/validate',
                            },{
                                text: 'Custom Pipes',
                                link: '/moost/pipes/custom',
                            }]
                        },
                        {
                            text: 'Logging',
                            link: '/moost/logging',
                        },
                        {
                            text: 'Locale and Translation',
                            link: '/moost/i18n',
                        },
                        {
                            text: 'Opentelemetry in Moost',
                            link: '/moost/otel',
                        },
                    ],
                    
                },
                        {
                            text: 'Metadata (Mate)',
                            collapsed: false,
                            items: [
                                {
                                    text: 'Introduction to Metadata',
                                    link: '/moost/meta/'
                                },
                                {
                                    text: 'General-Purpose Metadata',
                                    link: '/moost/meta/common'
                                },
                                {
                                    text: 'Customizing Metadata',
                                    link: '/moost/meta/custom'
                                },
                                {
                                    text: 'Controller Metadata',
                                    link: '/moost/meta/controller'
                                },
                                
                                {
                                    text: 'Metadata Inheritance',
                                    link: '/moost/meta/inherit'
                                },
                                
                            ]
                        },],
            '/webapp/': [
                {
                    text: 'Getting Started',
                    link: '/webapp/',
                },
                {
                    text: 'Routing & Data',
                    collapsed: false,
                    items: [
                        {
                            text: 'Routing & Handlers',
                            link: '/webapp/routing',
                        },
                        {
                            text: 'Reading Request Data',
                            link: '/webapp/request',
                        },
                        {
                            text: 'Responses & Errors',
                            link: '/webapp/response',
                        },
                        {
                            text: 'Controllers',
                            link: '/webapp/controllers',
                        },
                    ],
                },
                {
                    text: 'Architecture',
                    collapsed: false,
                    items: [
                        {
                            text: 'Dependency Injection',
                            link: '/webapp/di',
                        },
                        {
                            text: 'Interceptors',
                            link: '/webapp/interceptors',
                        },
                        {
                            text: 'Custom Resolvers & Pipes',
                            link: '/webapp/resolvers',
                        },
                        {
                            text: 'Validation',
                            link: '/webapp/validation',
                        },
                    ],
                },
                {
                    text: 'Security',
                    collapsed: false,
                    items: [
                        {
                            text: 'Authentication',
                            link: '/webapp/auth',
                        },
                        {
                            text: 'Guards & Authorization',
                            link: '/webapp/guards',
                        },
                        {
                            text: 'Body Limits & Security',
                            link: '/webapp/security',
                        },
                    ],
                },
                {
                    text: 'Dev & SSR',
                    collapsed: false,
                    items: [
                        {
                            text: 'Vue + Moost (SSR)',
                            link: '/webapp/ssr',
                        },
                        {
                            text: 'Vite Plugin',
                            link: '/webapp/vite',
                        },
                        {
                            text: 'Programmatic Fetch (SSR)',
                            link: '/webapp/fetch',
                        },
                    ],
                },
                {
                    text: 'Extras',
                    collapsed: false,
                    items: [
                        {
                            text: 'Static Files & Proxy',
                            link: '/webapp/static',
                        },
                        {
                            text: 'Swagger Integration',
                            link: '/webapp/swagger',
                        },
                        {
                            text: 'Benchmarks',
                            link: '/webapp/benchmarks',
                        },
                    ],
                }],
            '/wsapp/': [
                {
                    text: 'Quick Start',
                    link: '/wsapp/',
                },
                {
                    text: 'Core',
                    collapsed: false,
                    items: [
                        { text: 'Handlers', link: '/wsapp/handlers' },
                        { text: 'Routing', link: '/wsapp/routing' },
                        { text: 'Request Data', link: '/wsapp/request' },
                        { text: 'Rooms & Broadcasting', link: '/wsapp/rooms' },
                    ],
                },
                {
                    text: 'Advanced',
                    collapsed: false,
                    items: [
                        { text: 'HTTP Integration', link: '/wsapp/integration' },
                        { text: 'Error Handling', link: '/wsapp/errors' },
                        { text: 'Client', link: '/wsapp/client' },
                        { text: 'Wire Protocol', link: '/wsapp/protocol' },
                        { text: 'Testing', link: '/wsapp/testing' },
                    ],
                },
            ],
            '/cliapp/': [
                {
                    text: 'Quick Start',
                    link: '/cliapp/',
                },
                {
                    text: 'Core',
                    collapsed: false,
                    items: [
                        { text: 'Commands', link: '/cliapp/commands' },
                        { text: 'Options & Arguments', link: '/cliapp/options' },
                        { text: 'Controllers', link: '/cliapp/controllers' },
                        { text: 'Help System', link: '/cliapp/help' },
                    ],
                },
                {
                    text: 'Advanced',
                    collapsed: false,
                    items: [
                        { text: 'Interceptors', link: '/cliapp/interceptors' },
                        { text: 'Advanced', link: '/cliapp/advanced' },
                    ],
                },
            ],
            // '/config/': [
            //     {
            //         text: 'Config',
            //         items: [
            //             {
            //                 text: 'Configuring Wooks',
            //                 link: '/config/',
            //             },
            //         ],
            //     },
            // ],
        },
    },
})
