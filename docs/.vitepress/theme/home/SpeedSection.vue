<script setup lang="ts">
import SectionHead from './SectionHead.vue'

/** The traffic mix of /webapp/benchmarks: keep both the same. */
const RESULTS = [
    ['Fastify, no DI', 126132],
    ['Moost', 109510],
    ['NestJS on Fastify', 85491],
    ['Express, no DI', 65806],
    ['NestJS on Express', 53532],
] as const

const format = (value: number) => value.toLocaleString('en-US')
</script>

<template>
    <section class="slant">
        <div class="inner split">
            <SectionHead
                title="Structure that stays light."
                line="Requests per second, for a weighted mix of 20 request kinds on a SaaS API."
                more="/webapp/benchmarks"
                about="the benchmark, and where NestJS is faster"
            />
            <div>
                <dl>
                    <div v-for="[name, value] in RESULTS" :key="name" :class="{ moost: name === 'Moost' }">
                        <dt>{{ name }}</dt>
                        <dd>
                            <i :style="{ width: `${(value / RESULTS[0][1]) * 100}%` }"></i>
                            <b>{{ format(value) }}</b>
                        </dd>
                    </div>
                </dl>
                <p>
                    December 2026 on an M4 MacBook Air: Moost 0.7.16, NestJS 12.6.3, Fastify 5.12.8. With
                    simulated Redis calls, Moost has 1.16 times the throughput of NestJS on Fastify.
                </p>
            </div>
        </div>
    </section>
</template>

<style scoped>
dl {
    display: grid;
    gap: 12px;
    margin: 0;
}
dl div {
    display: grid;
    gap: 4px 16px;
}
dt {
    font-size: 16px;
    font-weight: 650;
}
dd {
    display: grid;
    grid-template-columns: 1fr 5em;
    align-items: center;
    gap: 14px;
    margin: 0;
}
i {
    height: 26px;
    border-radius: 6px;
    background: #7f9ae4;
}
b {
    font-size: 17px;
    font-variant-numeric: tabular-nums;
    text-align: right;
}
.moost i {
    background: #ff269b;
}
.moost :is(dt, b) {
    color: var(--pink);
    font-weight: 800;
}
p {
    margin: 18px 0 0;
    color: var(--vp-c-text-2);
    font-size: 14.5px;
    line-height: 1.5;
}
@media (min-width: 640px) {
    dl div {
        grid-template-columns: 10em 1fr;
        align-items: center;
    }
}
</style>
