<script setup lang="ts">
import SectionHead from './SectionHead.vue'

/** The strongest of each kind, and the page that leads to the rest. */
type Link = [text: string, href: string]
const GROUPS: Array<[title: string, all: string, links: Link[]]> = [
    [
        'HTTP',
        '/webapp/',
        [
            ['Routes with wildcards', '/webapp/routing#wildcards'],
            ['Guards', '/webapp/guards'],
            ['Vue with server rendering', '/webapp/ssr'],
            ['Static files and proxy', '/webapp/static'],
            ['Call your API in-process', '/webapp/fetch'],
        ],
    ],
    [
        'WebSocket',
        '/wsapp/',
        [
            ['Rooms and broadcasts', '/wsapp/rooms'],
            ['One port with HTTP', '/wsapp/integration'],
            ['A client for the browser', '/wsapp/client'],
            ['Test helpers', '/wsapp/testing'],
        ],
    ],
    [
        'CLI',
        '/cliapp/',
        [
            ['Options and flags', '/cliapp/options'],
            ['Help from your decorators', '/cliapp/help'],
            ['Command aliases', '/cliapp/commands'],
        ],
    ],
    [
        'Workflows',
        '/wf/',
        [
            ['Conditions and loops', '/wf/schemas'],
            ['Resume by form or email', '/wf/forms'],
            ['Steps that try again', '/wf/errors'],
            ['Watch each step', '/wf/spies'],
        ],
    ],
    [
        'MCP',
        '/mcp/',
        [
            ['Tools for AI assistants', '/mcp/'],
            ['Your models as their input', '/mcp/#the-first-tool'],
            ['Rights for each tool', '/mcp/rights'],
            ['Progress of long work', '/mcp/#during-a-call'],
        ],
    ],
    [
        'Core',
        '/moost/what',
        [
            ['Dependency injection', '/moost/di/'],
            ['Pipes', '/moost/pipes/'],
            ['Your own decorators', '/moost/custom-decorators'],
            ['Errors in the user’s language', '/moost/i18n'],
            ['Graceful shutdown', '/moost/app-dispose#graceful-shutdown'],
        ],
    ],
]
</script>

<template>
    <section>
        <div class="inner">
            <SectionHead title="What else you get." />
            <div class="groups show">
                <div v-for="[title, all, links] in GROUPS" :key="title">
                    <h3>{{ title }}</h3>
                    <ul>
                        <li v-for="[text, href] in links" :key="text">
                            <a :href="href">{{ text }}</a>
                        </li>
                    </ul>
                    <p class="links">
                        <a :href="all"
                            >See all<span class="visually-hidden"> of {{ title }}</span></a
                        >
                    </p>
                </div>
            </div>
        </div>
    </section>
</template>

<style scoped>
.groups {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 32px 28px;
}
h3 {
    padding-bottom: 10px;
    border-bottom: 3px solid var(--vp-c-brand-1);
    font-size: 20px;
    font-weight: 760;
}
ul {
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
}
li {
    margin: 0;
}
li a {
    display: block;
    padding: 4px 0;
    font-size: 15.5px;
    line-height: 1.45;
}
li a:hover {
    color: var(--vp-c-brand-1);
    text-decoration: underline;
    text-underline-offset: 4px;
}
.links {
    margin: 10px 0 0;
    font-size: 15px;
}
@media (min-width: 960px) {
    .groups {
        grid-template-columns: repeat(3, 1fr);
    }
}
@media (max-width: 639px) {
    .groups {
        column-gap: 20px;
    }
    li a {
        font-size: 14px;
    }
}
</style>
