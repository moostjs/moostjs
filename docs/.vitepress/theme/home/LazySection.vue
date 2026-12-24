<script setup lang="ts">
import MarkedCode from './MarkedCode.vue'
import SectionHead from './SectionHead.vue'

const CODE = `
@Post('theme/:id')
theme(
  @Param('id') id: string,
  ‹own|@Cookie('theme')› theme: string,
) {
  return { id, theme }
}`
</script>

<template>
    <section>
        <div class="inner split">
            <SectionHead
                decorator="@Cookie('theme')"
                title="Read only what you need."
                line="Cookies and the body are parsed when a handler asks for them."
                more="/webapp/request"
                about="reading a request"
            />
            <div class="pair">
                <ul aria-label="The request">
                    <li class="read">
                        <b>Path</b><code>/orders/theme/A-7</code><span>read</span>
                    </li>
                    <li class="read"><b>Cookie</b><code>theme=dark</code><span>read</span></li>
                    <li><b>Body</b><code>{broken</code><span>never parsed</span></li>
                </ul>
                <div class="sheet night">
                    <MarkedCode :code="CODE" />
                    <p class="answer"><b>201</b><code>{"id":"A-7","theme":"dark"}</code></p>
                </div>
            </div>
        </div>
    </section>
</template>

<style scoped>
.pair {
    display: grid;
    gap: 16px;
}
ul {
    display: grid;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
}
li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 14px;
    margin: 0;
    padding: 11px 16px;
    border: 2px dashed var(--line);
    border-radius: 12px;
    font-size: 15px;
}
li b {
    min-width: 4.4em;
}
li span {
    margin-left: auto;
    color: var(--vp-c-text-2);
    font-size: 14.5px;
    font-weight: 600;
}
.read {
    border: 2px solid #c4126c;
}
.read span {
    color: var(--pink);
}
code {
    font-family: var(--vp-font-family-mono);
    font-size: 14px;
}
.answer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 14px;
    margin: 0;
    padding: 12px 18px;
    border-top: 1px solid var(--line);
}
.answer b {
    padding: 1px 10px;
    border-radius: 6px;
    background: #0a7550;
    font-size: 14px;
}
</style>
