<script setup lang="ts">
import MarkedCode from './MarkedCode.vue'
import SectionHead from './SectionHead.vue'

const MODEL = `
export interface NewOrder {
    ‹anno|@meta.label› 'Email'
    email: string.email

    ‹anno|@expect.min› 1
    ‹anno|@expect.max› 20
    seats: number.int

    ‹anno|@expect.maxLength› 200
    note?: string
}`

/** From the answer to `{ "email": "robin@", "seats": 40 }`. */
const ERRORS = [
    ['email', 'Invalid email format.'],
    ['seats', 'Expected maximum 20, got 40'],
]

/** The schema NewOrder in /api-docs/spec.json. */
const FIELDS = [
    ['email', 'string', 'Email', true],
    ['seats', 'integer', '1 to 20', true],
    ['note', 'string', 'up to 200 characters', false],
] as const
</script>

<template>
    <section class="band">
        <div class="inner">
            <SectionHead
                decorator="@Body()"
                title="One model, checked and documented."
                line="An .as type validates the request and fills your OpenAPI page."
                more="/validation/"
                about="validation"
            />
            <div class="three show">
                <div class="sheet night">
                    <p class="file">new-order.as</p>
                    <MarkedCode :code="MODEL" />
                </div>
                <div class="card">
                    <h3>Wrong data stops here</h3>
                    <p class="status"><b class="bad">400</b> Bad Request</p>
                    <dl>
                        <div v-for="[path, message] in ERRORS" :key="path">
                            <dt>{{ path }}</dt>
                            <dd>{{ message }}</dd>
                        </div>
                    </dl>
                </div>
                <div class="card">
                    <h3>Swagger knows it too</h3>
                    <p class="status"><b>POST</b> /orders</p>
                    <dl>
                        <div v-for="[name, type, rule, required] in FIELDS" :key="name">
                            <dt>
                                {{ name }}<i v-if="required" title="required">*</i>
                                <span>{{ type }}</span>
                            </dt>
                            <dd>{{ rule }}</dd>
                        </div>
                    </dl>
                </div>
            </div>
        </div>
    </section>
</template>

<style scoped>
.three {
    display: grid;
    gap: 20px;
}
.three > * {
    min-width: 0;
}
.card {
    padding: 22px 24px;
    border-radius: 14px;
    background: var(--vp-c-bg);
}
h3 {
    font-size: 20px;
    font-weight: 760;
    line-height: 1.25;
}
.status {
    margin: 14px 0 0;
    font-family: var(--vp-font-family-mono);
    font-size: 15px;
}
.status b {
    margin-right: 8px;
    padding: 2px 10px;
    border-radius: 6px;
    background: #0a7550;
    color: #fff;
    font-size: 14px;
}
.status .bad {
    background: #c4126c;
}
dl {
    margin: 14px 0 0;
}
dl div {
    padding: 10px 0;
    border-top: 1px solid var(--line);
}
dt {
    font-family: var(--vp-font-family-mono);
    font-size: 15px;
    font-weight: 700;
}
dt i {
    color: var(--pink);
    font-style: normal;
}
dt span {
    margin-left: 8px;
    color: var(--vp-c-brand-1);
    font-weight: 500;
}
dd {
    margin: 2px 0 0;
    color: var(--vp-c-text-2);
    font-size: 15.5px;
}
@media (min-width: 720px) {
    .three {
        grid-template-columns: 1fr 1fr;
    }
    .sheet {
        grid-column: 1 / 3;
    }
}
@media (min-width: 1000px) {
    .three {
        grid-template-columns: 5fr 4fr 4fr;
        gap: 24px;
    }
    .sheet {
        grid-column: auto;
    }
}
</style>
