<script setup lang="ts">
import StartLinks from './StartLinks.vue'
</script>

<template>
    <section class="hero">
        <div class="paper" aria-hidden="true"></div>
        <div class="inner">
            <div class="text">
                <p class="name">Moost</p>
                <h1>One controller. Every event.</h1>
                <p class="line">
                    <span>HTTP, WebSocket, CLI, workflows and MCP</span>
                    <span>{{ ' ' }}in one TypeScript framework, without module classes.</span>
                </p>
                <StartLinks also="GitHub" href="https://github.com/moostjs/moostjs" />
            </div>
            <div class="emblem" aria-hidden="true">
                <i class="http">GET</i>
                <i class="ws">ws://</i>
                <i class="cli">$ _</i>
                <i class="wf"><b></b><b></b><b></b></i>
                <i class="mcp">MCP</i>
                <!-- The chain of the logo. -->
                <svg viewBox="4 40 142 69">
                    <defs>
                        <linearGradient id="moost-chain" x1="0" y1="1" x2="1" y2="0">
                            <stop offset="0" stop-color="#ff7a59" />
                            <stop offset="0.42" stop-color="#ff269b" />
                            <stop offset="1" stop-color="#c21fb4" />
                        </linearGradient>
                    </defs>
                    <path
                        fill="url(#moost-chain)"
                        fill-rule="evenodd"
                        clip-rule="evenodd"
                        d="M111 56H112.5C122.717 56 131 64.2827 131 74.5C131 84.7173 122.717 93 112.5 93H111C105.942 102.021 98.0887 107 88.0122 107H112.5C130.449 107 145 92.4493 145 74.5C145 56.5507 130.449 42 112.5 42H88.0122C98.0887 42 105.942 46.9792 111 56ZM88.0122 56L74 42H72.5C54.5507 42 40 56.5507 40 74.5C40 92.4493 54.5507 107 72.5 107H74L88.0122 93H72.5C62.2827 93 54 84.7173 54 74.5C54 64.2827 62.2827 56 72.5 56H88.0122Z"
                    />
                    <rect
                        x="12"
                        y="49"
                        width="91"
                        height="51"
                        rx="25.5"
                        fill="none"
                        stroke="url(#moost-chain)"
                        stroke-width="14"
                    />
                </svg>
            </div>
        </div>
    </section>
</template>

<style scoped>
.landing .hero {
    margin-top: calc((var(--vp-nav-height) + var(--vp-layout-top-height, 0px)) * -1);
    padding-top: calc(var(--vp-nav-height) + var(--vp-layout-top-height, 0px) + 32px);
    padding-bottom: 52px;
    background: linear-gradient(var(--band), var(--vp-c-bg));
}
.paper {
    position: absolute;
    inset: 0;
    background-image: radial-gradient(var(--line) 1.6px, transparent 2px);
    background-size: 32px 32px;
    mask-image: linear-gradient(#000, transparent 85%);
    pointer-events: none;
}
.inner {
    position: relative;
    display: grid;
    justify-items: center;
    gap: 32px;
    text-align: center;
}
.name {
    margin: 0 0 14px;
    color: var(--vp-c-brand-1);
    font-family: var(--font-display);
    font-stretch: 112%;
    font-size: 22px;
    font-weight: 760;
    letter-spacing: -0.01em;
}
h1 {
    max-width: 9em;
    font-size: clamp(34px, 9.6vw, 52px);
    font-weight: 820;
    line-height: 1.05;
    letter-spacing: -0.03em;
}
.line {
    margin: 16px 0 0;
    color: var(--vp-c-text-2);
    font-size: 20px;
    line-height: 1.5;
    text-wrap: balance;
}
.start-links {
    justify-content: center;
    margin-top: 28px;
}
/* The way in. */
.start-links :deep(a:first-child) {
    background: #2c50ad;
    color: #fff;
}
.start-links :deep(a:first-child:hover) {
    background: #23408c;
}

/* The chain that holds the five events. */
.emblem {
    --width: 280px;

    position: relative;
    order: -1;
    width: var(--width);
    padding: calc(var(--width) * 0.14) 0;
}
.emblem::before {
    content: '';
    position: absolute;
    inset: -4% -10%;
    background:
        radial-gradient(closest-side at 32% 40%, rgba(87, 127, 230, 0.55), transparent),
        radial-gradient(closest-side at 70% 62%, rgba(255, 38, 155, 0.34), transparent);
    filter: blur(18px);
}
svg {
    position: relative;
    display: block;
    width: 90%;
    margin-inline: auto;
    filter: drop-shadow(0 18px 22px rgba(70, 14, 78, 0.32));
}
i {
    position: absolute;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 0.35em;
    height: 2.2em;
    padding: 0 0.85em;
    border-radius: 0.6em;
    background: #2c50ad;
    box-shadow: 0 12px 22px -10px rgba(20, 32, 80, 0.75);
    color: #fff;
    font-family: var(--vp-font-family-mono);
    font-size: calc(var(--width) * 0.05);
    font-style: normal;
    font-weight: 700;
}
.http {
    top: 0;
    left: 6%;
}
.ws {
    top: 4%;
    right: 2%;
}
.cli {
    bottom: 3%;
    left: 0;
}
.wf {
    right: 8%;
    bottom: 0;
}
.wf b {
    width: 0.75em;
    height: 0.75em;
    border-radius: 50%;
    background: #fff;
}
.mcp {
    bottom: -5%;
    left: 38%;
}
/* The step that waits. */
.wf b:nth-child(2) {
    background: #ff93cd;
}
.wf b:last-child {
    background: none;
    box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.7);
}
@media (min-width: 560px) {
    .line span {
        display: block;
    }
}
@media (min-width: 860px) {
    .landing .hero {
        padding-top: calc(var(--vp-nav-height) + var(--vp-layout-top-height, 0px) + 60px);
        padding-bottom: 92px;
    }
    .inner {
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        justify-items: start;
        text-align: left;
    }
    .start-links {
        justify-content: flex-start;
    }
    .emblem {
        --width: clamp(320px, 36vw, 500px);

        order: 0;
    }
}
</style>
