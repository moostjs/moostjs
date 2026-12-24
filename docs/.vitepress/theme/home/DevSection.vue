<script setup lang="ts">
import MarkedCode from './MarkedCode.vue'
import SectionHead from './SectionHead.vue'

const TERMINAL = `
‹anno|$› npm create moost@latest my-app
‹anno|$› npm run dev

‹anno|$› curl localhost:3000/hello/Robin
Hello Robin

‹anno|# you change the text and save›
‹own|Hot update: src/controllers/app.controller.ts›

‹anno|$› curl localhost:3000/hello/Robin
Good morning, Robin`
</script>

<template>
    <section>
        <div class="inner split">
            <SectionHead
                title="Save. It is live."
                line="A new HTTP app runs on Vite, and picks up each change without a restart."
                more="/webapp/vite"
                about="the Vite plugin"
            />
            <div class="sheet night">
                <MarkedCode :code="TERMINAL" />
            </div>
        </div>
    </section>
</template>
