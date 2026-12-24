<script setup lang="ts">
import { onMounted, ref } from 'vue'

import SectionHead from './SectionHead.vue'

const COMMAND = 'npx skills add moostjs/moostjs'

const copied = ref(false)
/** It copies with JavaScript only. */
const ready = ref(false)
onMounted(() => (ready.value = true))
let timer: ReturnType<typeof setTimeout> | undefined

async function copy(): Promise<void> {
    try {
        await navigator.clipboard.writeText(COMMAND)
    } catch {
        return // The browser forbids it: the command can still be selected.
    }
    copied.value = true
    clearTimeout(timer)
    timer = setTimeout(() => (copied.value = false), 1600)
}
</script>

<template>
    <section id="ai-agent-skill" class="slant">
        <div id="for-llms" class="inner split">
            <SectionHead
                title="Your AI already speaks it."
                line="One command adds the skill for the framework and every adapter."
            >
                <a href="https://skills.sh">Agent skills</a>
                <a href="/llms.txt" target="_self">llms.txt</a>
            </SectionHead>
            <div>
                <div class="command night">
                    <code><i aria-hidden="true">$</i> npx skills add <b>moostjs/moostjs</b></code>
                    <button v-show="ready" type="button" :aria-label="`Copy: ${COMMAND}`" @click="copy">
                        {{ copied ? 'Copied' : 'Copy' }}
                    </button>
                </div>
                <ul>
                    <li v-for="agent in ['Claude Code', 'Cursor', 'Windsurf', 'Codex']" :key="agent">
                        {{ agent }}
                    </li>
                </ul>
            </div>
            <p class="visually-hidden" role="status">{{ copied ? 'Copied' : '' }}</p>
        </div>
    </section>
</template>

<style scoped>
.command {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 18px 18px 18px 26px;
    border-radius: 14px;
    background: var(--vp-c-bg);
}
.landing .command code {
    font-family: var(--vp-font-family-mono);
    font-size: clamp(13px, 1.5vw, 18px);
    overflow-wrap: anywhere;
}
i {
    color: var(--vp-c-text-2);
    font-style: normal;
}
b {
    color: var(--vp-c-brand-1);
}
button {
    flex: none;
    min-width: 82px;
    padding: 9px 14px;
    border-radius: 8px;
    background: var(--vp-c-brand-1);
    color: var(--vp-c-bg);
    font-size: 14px;
    font-weight: 700;
}
button:hover {
    background: #fff;
}
ul {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 28px;
    margin: 16px 0 0;
    padding: 0 0 0 26px;
    list-style: none;
}
li {
    margin: 0;
    color: var(--vp-c-text-2);
    font-size: 15px;
    font-weight: 600;
}
@media (max-width: 479px) {
    .command {
        padding: 14px 12px 14px 16px;
    }
    ul {
        padding-left: 16px;
    }
}
</style>
