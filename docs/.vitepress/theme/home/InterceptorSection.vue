<script setup lang="ts">
import MarkedCode from './MarkedCode.vue'
import SectionHead from './SectionHead.vue'

const CODE = `
const audit = defineAfterInterceptor(() => {
  const event = current().get(eventTypeKey)
  const { getRoute } = useControllerContext()

  useLogger('audit').info(\`\${event} \${getRoute()}\`)
})

‹own|app.applyGlobalInterceptors(audit)›`

const LOG = [
    ['http', '/orders/ship/:id'],
    ['ws:message', '/orders/:id'],
    ['CLI', 'orders/ship/:id'],
    ['WF', '/orders/sign'],
]
</script>

<template>
    <section class="band">
        <div class="inner">
            <SectionHead
                decorator="@Intercept(audit)"
                title="One interceptor for all."
                line="Logging, timing, error handling: write it once, for every event."
                more="/moost/interceptors"
                about="interceptors"
            />
            <div class="flow show">
                <div class="sheet night">
                    <p class="file">audit.ts</p>
                    <MarkedCode :code="CODE" />
                </div>
                <ul aria-label="What it logs">
                    <li v-for="[event, route] in LOG" :key="event">
                        <span>audit</span><b>{{ event }}</b
                        ><code>{{ route }}</code>
                    </li>
                </ul>
            </div>
        </div>
    </section>
</template>

<style scoped>
.flow {
    display: grid;
    gap: 20px;
}
.flow > * {
    min-width: 0;
}
ul {
    display: grid;
    gap: 12px;
    margin: 0;
    padding: 0;
    list-style: none;
}
li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 14px;
    margin: 0;
    padding: 12px 18px;
    border-left: 6px solid #ff269b;
    border-radius: 10px;
    background: var(--vp-c-bg);
    font-family: var(--vp-font-family-mono);
    font-size: 15px;
}
li span {
    color: var(--vp-c-text-2);
}
li b {
    min-width: 6em;
    color: var(--pink);
}
@media (min-width: 1000px) {
    .flow {
        grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
        gap: 24px;
    }
}
</style>
