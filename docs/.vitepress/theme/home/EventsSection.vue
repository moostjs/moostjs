<script setup lang="ts">
import MarkedCode from './MarkedCode.vue'
import SectionHead from './SectionHead.vue'

/** One controller, and what each kind of event gets from it. */
const method = (event: string) => {
    const line = (id: string, code: string) => (id === event ? `‹own|${code}›` : code)
    return `
@Controller('orders')
export class OrdersController {
  constructor(private orders: Orders) {}

  ${line('http', "@Post('ship/:id')")}
  ${line('ws', "@Message('ship', ':id')")}
  ${line('cli', "@Cli('ship/:id')")}
  ship(@Param('id') id: string) {
    return this.orders.ship(id)
  }
}`
}

const step = `
@Controller('orders')
export class OrdersController {
  ‹own|@Step('sign')›
  sign(
    @WorkflowParam('context') order: Order,
    @WorkflowParam('input') name?: string,
  ) {
    if (!name) return { inputRequired: 'signature' }
    order.signedBy = name
  }
}`

const tool = `
@Controller('orders')
export class OrdersController {
  constructor(private orders: Orders) {}

  ‹own|@McpTool('ship_order')›
  shipOrder(@McpInput() input: OrderId) {
    return this.orders.ship(input.id)
  }
}`

const EVENTS = [
    {
        id: 'http',
        name: 'HTTP',
        text: 'a request',
        code: method('http'),
        ask: '‹anno|$› curl -X POST localhost:3000/orders/ship/A-7',
        answer: '{"id":"A-7","status":"shipped"}',
        note: '201 Created',
    },
    {
        id: 'ws',
        name: 'WebSocket',
        text: 'a message',
        code: method('ws'),
        ask: '‹anno|→› {"event":"ship","path":"/orders/A-7","id":1}',
        answer: '‹anno|←› {"id":1,"data":{"id":"A-7","status":"shipped"}}',
        note: 'Reply to message 1',
    },
    {
        id: 'cli',
        name: 'CLI',
        text: 'a command',
        code: method('cli'),
        ask: '‹anno|$› my-app orders ship A-7',
        answer: `{
  "id": "A-7",
  "status": "shipped"
}`,
        note: 'Exit code 0',
    },
    {
        id: 'wf',
        name: 'Workflow',
        text: 'a step',
        code: step,
        ask: "await wf.start('orders/delivery', { id: 'A-7' })",
        answer: `{
  finished: false,
  stepId: '/orders/sign',
  inputRequired: 'signature',
  …
}`,
        note: 'Paused, until somebody signs',
    },
    {
        id: 'mcp',
        name: 'MCP',
        text: 'an AI tool',
        code: tool,
        ask: `‹anno|You:› Ship order A-7, please.
‹anno|Claude →› ship_order {"id":"A-7"}`,
        answer: '{"id":"A-7","status":"shipped"}',
        note: 'Claude reads the answer',
    },
]
</script>

<template>
    <section class="band">
        <div class="inner">
            <SectionHead
                decorator="@Controller('orders')"
                title="Pick an event."
                line="One method answers three of them. The workflow step and the AI tool live next to it."
                more="/moost/what"
                about="controllers and events"
            />
            <div class="stage show">
                <fieldset>
                    <legend class="visually-hidden">Which event comes in?</legend>
                    <label v-for="event in EVENTS" :key="event.id">
                        <input
                            class="visually-hidden"
                            type="radio"
                            name="event"
                            autocomplete="off"
                            :value="event.id"
                            :checked="event.id === 'http'"
                        /><b>{{ event.name }}</b
                        >{{ event.text }}
                    </label>
                </fieldset>
                <template v-for="event in EVENTS" :key="event.id">
                    <div :class="['sheet', 'night', 'code', event.id]">
                        <p class="file">orders.controller.ts</p>
                        <MarkedCode :code="event.code" />
                    </div>
                    <div :class="['talk', event.id]">
                        <div class="sheet night">
                            <p class="file">The call</p>
                            <MarkedCode :code="event.ask" />
                        </div>
                        <div class="answer">
                            <p>{{ event.note }}</p>
                            <MarkedCode :code="event.answer" />
                        </div>
                    </div>
                </template>
            </div>
        </div>
    </section>
</template>

<style scoped>
.stage {
    display: grid;
    gap: 20px;
}
.stage > * {
    min-width: 0;
}
fieldset {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin: 0;
    padding: 0;
    border: 0;
}
label {
    display: grid;
    padding: 12px 18px;
    border: 2px solid #2c50ad;
    border-radius: 14px;
    background: var(--vp-c-bg);
    color: var(--vp-c-text-2);
    font-size: 15px;
    line-height: 1.4;
    cursor: pointer;
}
/* Five of them on a phone: the first is wide, the others stand in pairs. */
label:first-of-type {
    grid-column: 1 / -1;
}
label b {
    color: var(--vp-c-text-1);
    font-family: var(--font-display);
    font-stretch: 108%;
    font-size: 20px;
    font-weight: 760;
}
label:hover {
    background: color-mix(in srgb, #2c50ad 14%, var(--vp-c-bg));
}
label:has(:checked),
label:has(:checked) b {
    color: #fff;
}
label:has(:checked) {
    border-color: #c4126c;
    background: #c4126c;
}
label:has(:focus-visible) {
    outline: 2px solid var(--vp-c-text-1);
    outline-offset: 2px;
}
/* The state of the radio buttons: it works without JavaScript. */
.stage:has([value='http']:checked) :is(.ws, .cli, .wf, .mcp),
.stage:has([value='ws']:checked) :is(.http, .cli, .wf, .mcp),
.stage:has([value='cli']:checked) :is(.http, .ws, .wf, .mcp),
.stage:has([value='wf']:checked) :is(.http, .ws, .cli, .mcp),
.stage:has([value='mcp']:checked) :is(.http, .ws, .cli, .wf) {
    display: none;
}
.talk {
    display: flex;
    flex-direction: column;
    gap: 20px;
}
.answer {
    display: flex;
    flex: 1;
    flex-direction: column;
    justify-content: center;
    padding: 10px 0;
    border: 2px solid #c4126c;
    border-radius: 14px;
    background: var(--vp-c-bg);
}
.answer p {
    margin: 0;
    padding: 0 20px;
    color: var(--pink);
    font-family: var(--font-display);
    font-size: 24px;
    font-weight: 760;
}
.landing .answer pre {
    padding: 10px 0 4px;
}
.landing .answer :deep(code) {
    padding: 0 20px;
    font-size: 14.5px;
}
.landing .answer :deep(.part) {
    --part: var(--pink);
}
@media (min-width: 720px) {
    fieldset {
        grid-template-columns: repeat(5, 1fr);
    }
    label:first-of-type {
        grid-column: auto;
    }
}
@media (min-width: 1000px) {
    .stage {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        /* The height of the longest code: nothing below moves. */
        grid-template-rows: auto minmax(326px, auto);
        gap: 20px 24px;
    }
    fieldset {
        grid-column: 1 / 3;
    }
}
</style>
