<script setup lang="ts">
const ROW = 88
const H = 56
const main = { x: 60, w: 260 }
const side = { x: 420, w: 210 }
const top = (row: number) => 10 + row * ROW
const mid = (row: number) => top(row) + H / 2

const steps = [
  { n: 1, row: 0, text: 'Event arrives' },
  { n: 2, row: 1, text: 'Create the event context' },
  { n: 3, row: 2, text: 'Find the handler' },
  { n: 4, row: 3, text: 'Get the controller' },
  { n: 5, row: 4, text: 'Before hooks', kind: 'hook' },
  { n: 6, row: 5, text: 'Arguments: pipes, validation' },
  { n: 7, row: 6, text: 'Your handler', kind: 'handler' },
  { n: 8, row: 7, text: 'After hooks', kind: 'hook' },
  { n: 9, row: 7, text: 'Error hooks', kind: 'hook', side: true },
  { n: 10, row: 8, text: 'Error', kind: 'error', side: true },
  { n: 11, row: 9, text: 'Final response' },
  { n: 12, row: 10, text: 'Return it to the caller' },
].map((s) => ({ ...s, ...(s.side ? side : main), y: top(s.row) }))

const cx = main.x + main.w / 2
const right = main.x + main.w
const sideCx = side.x + side.w / 2
const outer = side.x + side.w + 20
const errorX = side.x + 60

const down = [0, 1, 2, 3, 4, 5, 6].map((r) => `M${cx} ${top(r) + H}V${top(r + 1)}`)
const paths = [
  ...down,
  `M${cx} ${top(7) + H}V${top(9)}`,
  `M${cx} ${top(9) + H}V${top(10)}`,
  `M${main.x} ${mid(4)}H25V${mid(7)}H${main.x}`,
]
const errors = [
  `M${right} ${mid(3)}H${outer}V${mid(8)}H${side.x + side.w}`,
  `M${right} ${mid(4)}H${errorX}V${top(7)}`,
  `M${right} ${mid(7) - 12}H${side.x}`,
  `M${sideCx} ${top(7) + H}V${top(8)}`,
  `M${sideCx} ${top(8) + H}V${mid(9)}H${right}`,
]
const joins = [`M${right} ${mid(5)}H${errorX}`, `M${right} ${mid(6)}H${errorX}`]
const labels = [
  { x: right + 12, y: mid(3) - 7, text: 'cannot be created' },
  { x: right + 12, y: mid(4) - 7, text: 'throws' },
  { x: right + 12, y: mid(5) - 7, text: 'throws' },
  { x: right + 12, y: mid(6) - 7, text: 'throws' },
  { x: right + 12, y: mid(7) - 18, text: 'throws' },
  { x: right + 26, y: mid(7) + 26, text: 'solved' },
  { x: sideCx + 8, y: top(8) - 12, text: 'not solved' },
]
</script>

<template>
  <svg
    class="event-lifecycle"
    :viewBox="`0 0 670 ${top(10) + H + 10}`"
    role="img"
    aria-label="The twelve steps of an event, described in the list below"
  >
    <defs>
      <marker
        v-for="m in ['ok', 'err']"
        :id="`el-${m}`"
        :key="m"
        viewBox="0 0 10 10"
        refX="9"
        refY="5"
        markerWidth="7"
        markerHeight="7"
        orient="auto-start-reverse"
      >
        <path d="M0 0L10 5L0 10z" :class="`fill-${m}`" />
      </marker>
    </defs>
    <path v-for="d in paths" :key="d" :d="d" class="line" marker-end="url(#el-ok)" />
    <path :d="`M${side.x} ${mid(7) + 12}H${right}`" class="line" marker-end="url(#el-ok)" />
    <path v-for="d in errors" :key="d" :d="d" class="line err" marker-end="url(#el-err)" />
    <path v-for="d in joins" :key="d" :d="d" class="line err" />
    <text v-for="l in labels" :key="l.y" :x="l.x" :y="l.y" class="label">{{ l.text }}</text>
    <text :transform="`translate(18 ${mid(5) + 78}) rotate(-90)`" class="label">
      reply() skips the rest
    </text>
    <a v-for="s in steps" :key="s.n" :href="`#step${s.n}`">
      <rect :x="s.x" :y="s.y" :width="s.w" :height="H" rx="10" :class="s.kind" />
      <text :x="s.x + 16" :y="s.y + H / 2 + 5">{{ s.n }}. {{ s.text }}</text>
    </a>
  </svg>
</template>

<style scoped>
.event-lifecycle {
  display: block;
  width: 100%;
  max-width: 600px;
  margin: 16px auto;
  font-size: 15px;
}
.line {
  fill: none;
  stroke: var(--vp-c-text-2);
  stroke-width: 1.5;
}
.line.err {
  stroke: var(--vp-c-danger-1);
}
.fill-ok {
  fill: var(--vp-c-text-2);
}
.fill-err {
  fill: var(--vp-c-danger-1);
}
.label {
  fill: var(--vp-c-text-2);
  font-size: 13px;
}
a {
  text-decoration: none;
}
a text {
  fill: var(--vp-c-text-1);
}
a rect {
  fill: var(--vp-c-bg-soft);
  stroke: var(--vp-c-divider);
}
a rect.hook {
  fill: var(--vp-c-tip-soft);
  stroke: var(--vp-c-tip-1);
}
a rect.handler {
  fill: var(--vp-c-success-soft);
  stroke: var(--vp-c-success-1);
}
a rect.error {
  fill: var(--vp-c-danger-soft);
  stroke: var(--vp-c-danger-1);
}
a:hover rect,
a:focus-visible rect {
  stroke: var(--vp-c-text-1);
}
</style>
