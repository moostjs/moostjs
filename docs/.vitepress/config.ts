import { defineConfig, DefaultTheme } from 'vitepress'
import { llmstxtPlugin } from 'vitepress-plugin-llmstxt'
import { sidebar } from './sidebar'
import { atscriptGrammar } from './theme/atscript-grammar'
// import { configRu } from './config.ru'

const ogDescription = 'Moost — TypeScript framework with NestJS-style controllers, DI, pipes, and interceptors, without module ceremony. HTTP, WebSocket, CLI, workflows, and tools for AI assistants (MCP).'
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
                    { text: 'AI Tools (MCP)', link: '/mcp/' },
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

        sidebar,
    },
})
