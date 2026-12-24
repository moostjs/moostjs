<script setup lang="ts">
/** What a section says: a few words, one line, and where the docs go on. */
defineProps<{
    title: string
    /** The decorator that the heading wears, as a class does in code. Only one that fits the section. */
    decorator?: string
    line?: string
    /** The page of the docs. The slot is for a section with other links. */
    more?: string
    /** Ends 'Learn more about' for a screen reader. */
    about?: string
}>()
</script>

<template>
    <div class="head">
        <div>
            <code v-if="decorator" class="decorator" aria-hidden="true">{{ decorator }}</code>
            <h2>{{ title }}</h2>
            <p v-if="line" class="line">{{ line }}</p>
        </div>
        <p v-if="more || $slots.default" class="links">
            <slot
                ><a :href="more"
                    >Learn more<span class="visually-hidden"> about {{ about }}</span></a
                ></slot
            >
        </p>
    </div>
</template>

<style scoped>
.head {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    justify-content: space-between;
    gap: 14px 40px;
}
.decorator {
    display: block;
    margin-bottom: 3px;
    color: var(--pink);
    font-family: var(--vp-font-family-mono);
    font-size: 16px;
    font-weight: 600;
    line-height: 1.4;
}
.line {
    margin: 10px 0 0;
    color: var(--vp-c-text-2);
    font-size: 18px;
    line-height: 1.5;
    text-wrap: balance;
}
.links {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 24px;
    margin: 0;
}
</style>
