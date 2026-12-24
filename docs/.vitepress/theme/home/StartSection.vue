<script setup lang="ts">
import StartLinks from './StartLinks.vue'
</script>

<template>
    <section class="band night">
        <div class="inner">
            <h2>Start with one controller.</h2>
            <StartLinks also="GitHub" href="https://github.com/moostjs/moostjs" />
        </div>
    </section>
</template>

<style scoped>
.landing .night {
    padding-block: 96px;
    background: #2c50ad;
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
