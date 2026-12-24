<script setup lang="ts">
import SectionHead from './SectionHead.vue'
</script>

<template>
    <section class="slant">
        <div class="inner split">
            <SectionHead
                title="Traced, phase by phase."
                line="OpenTelemetry spans for every event. Your handlers stay as they are."
                more="/otel/"
                about="OpenTelemetry"
            />
            <!-- The spans of one request with one guard. -->
            <div class="span root">
                <p>POST /orders/ship/:id</p>
                <div class="row">
                    <div class="span before">
                        <p>Interceptors:before</p>
                        <div class="span guard"><p>Interceptor:AuthGuard</p></div>
                    </div>
                    <div class="span"><p>Arguments:resolve</p></div>
                    <div class="span handler"><p>Handler:/orders/ship/:id</p></div>
                </div>
            </div>
        </div>
    </section>
</template>

<style scoped>
.span {
    min-width: 0;
    padding: 12px;
    border-radius: 12px;
    background: #4a6fd4;
    color: #fff;
}
.span p {
    margin: 0;
    font-family: var(--vp-font-family-mono);
    font-size: 12.5px;
    font-weight: 600;
    line-height: 1.4;
    overflow-wrap: anywhere;
}
.root {
    padding: 18px;
    border-radius: 18px;
    background: #14234f;
}
.root > p {
    font-size: 16px;
}
.row {
    display: grid;
    gap: 12px;
    margin-top: 14px;
}
.before {
    background: #2c50ad;
}
.guard {
    margin-top: 10px;
    background: #23408c;
}
.span .handler {
    background: #c4126c;
}
.row > .span:nth-child(2) {
    background: #2c50ad;
}
@media (min-width: 760px) and (max-width: 1079px), (min-width: 1260px) {
    .row {
        grid-template-columns: 11fr 9fr 11fr;
    }
}
</style>
