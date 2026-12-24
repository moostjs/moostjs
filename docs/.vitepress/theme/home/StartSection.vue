<script setup lang="ts">
import StartLinks from './StartLinks.vue'
</script>

<template>
    <section class="slant night">
        <div class="inner">
            <h2>Start with one controller.</h2>
            <StartLinks also="GitHub" href="https://github.com/moostjs/moostjs" />
        </div>
    </section>
</template>

<style scoped>
.landing .night {
    padding-block: 112px 96px;
}
/* Down to the footer. */
.landing .night::before {
    background: #2c50ad;
    clip-path: polygon(0 40px, 100% 0, 100% 100%, 0 100%);
}
.start-links :deep(a) {
    box-shadow: none;
}
.inner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 28px 48px;
}
</style>
