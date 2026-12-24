<script setup lang="ts">
import { computed } from 'vue'

/** Code with coloured parts: `‹sort|ORDER BY …›` is the part `sort`. */
const props = defineProps<{ code: string }>()

const parts = computed(() =>
    props.code
        .trim()
        .split(/‹(\w+\|.*?)›/su)
        .map((text, i) => {
            if (i % 2 === 0) return { text }
            const at = text.indexOf('|')
            return { kind: text.slice(0, at), text: text.slice(at + 1) }
        }),
)
</script>

<template>
    <pre><code><template v-for="(part, i) in parts" :key="i"><b v-if="part.kind" :class="['part', part.kind]">{{ part.text }}</b><template v-else>{{ part.text }}</template></template></code></pre>
</template>
