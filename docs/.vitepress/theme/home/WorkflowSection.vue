<script setup lang="ts">
import MarkedCode from './MarkedCode.vue'
import SectionHead from './SectionHead.vue'

const STATE = `
{
  "schemaId": "/orders/delivery",
  "context": { "id": "A-7", "packed": true },
  "indexes": [1]
}`

const RESUME = `
await wf.resume(state, { input: 'Robin' })

‹anno|// finished: true›
‹anno|// signedBy: 'Robin'›`
</script>

<template>
    <section>
        <div class="inner">
            <SectionHead
                decorator="@Step('sign')"
                title="Workflows that can wait."
                line="A step asks for input. Store the state, go on days later."
                more="/wf/pause-resume"
                about="pausing a workflow"
            />
            <ol class="show">
                <li>
                    <h3>It runs</h3>
                    <p class="step"><i class="done" aria-hidden="true"></i>pack</p>
                    <p class="step"><i aria-hidden="true"></i>sign</p>
                    <p>Two steps of a delivery. The second needs a signature.</p>
                </li>
                <li class="wait">
                    <h3>It waits</h3>
                    <p>The whole state is plain JSON. Keep it where you like.</p>
                    <div class="sheet night"><MarkedCode :code="STATE" /></div>
                </li>
                <li>
                    <h3>It goes on</h3>
                    <p>At the same step, with the answer.</p>
                    <div class="sheet night"><MarkedCode :code="RESUME" /></div>
                </li>
            </ol>
        </div>
    </section>
</template>

<style scoped>
ol {
    display: grid;
    gap: 20px;
    margin-bottom: 0;
    padding: 0;
    list-style: none;
}
li {
    min-width: 0;
    margin: 0;
    padding: 22px;
    border-radius: 16px;
    background: var(--vp-c-brand-soft);
}
.wait {
    outline: 3px solid #ff269b;
}
h3 {
    font-size: 21px;
    font-weight: 760;
    line-height: 1.25;
}
li p {
    margin: 8px 0 0;
    font-size: 16px;
    line-height: 1.5;
}
li .sheet {
    margin-top: 16px;
}
.landing pre {
    padding: 14px 0;
}
.landing li :deep(code) {
    padding: 0 16px;
    font-size: 12.5px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}
.landing .step {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 14px;
    padding: 10px 14px;
    border-radius: 10px;
    background: var(--vp-c-bg);
    font-family: var(--vp-font-family-mono);
    font-weight: 700;
}
.step + .step {
    margin-top: 10px;
}
.step i {
    width: 16px;
    height: 16px;
    border: 3px solid #ff269b;
    border-radius: 50%;
}
.step .done {
    border-color: #0a8a5f;
    background: #0a8a5f;
}
@media (min-width: 960px) {
    ol {
        grid-template-columns: 4fr 7fr 6fr;
    }
}
</style>
