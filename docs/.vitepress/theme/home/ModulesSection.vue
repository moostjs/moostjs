<script setup lang="ts">
import MarkedCode from './MarkedCode.vue'
import SectionHead from './SectionHead.vue'

/** The wiring of one controller and one service, the shortest of both. */
const NEST = `
@Module({
  controllers: [OrdersController],
  providers: [OrdersService],
})
export class AppModule {}

const app = await NestFactory.create(AppModule)
await app.listen(3000)`

const MOOST = `
const app = new Moost()
app.adapter(new MoostHttp()).listen(3000)

‹own|app.registerControllers(OrdersController)›
await app.init()`
</script>

<template>
    <section>
        <div class="inner">
            <SectionHead
                decorator="@Injectable()"
                title="No modules to wire."
                line="Register the controller. Its services come from the constructor."
                more="/moost/why"
                about="Moost and NestJS"
            />
            <div class="two show">
                <div class="sheet night">
                    <p class="file"><b>NestJS</b> app.module.ts, main.ts</p>
                    <MarkedCode :code="NEST" />
                </div>
                <div class="sheet night moost">
                    <p class="file"><b>Moost</b> main.ts</p>
                    <MarkedCode :code="MOOST" />
                </div>
            </div>
            <p class="note">The controller and the service differ in their imports only.</p>
        </div>
    </section>
</template>

<style scoped>
.two {
    display: grid;
    gap: 20px;
}
.file b {
    margin-right: 10px;
    color: var(--vp-c-text-1);
    font-family: var(--font-display);
    font-size: 19px;
    font-weight: 760;
}
.moost {
    outline: 3px solid #ff269b;
}
.note {
    margin: 18px 0 0;
    color: var(--vp-c-text-2);
    font-size: 16px;
}
@media (min-width: 860px) {
    .two {
        grid-template-columns: 1fr 1fr;
        gap: 24px;
    }
}
</style>
