<script setup>
import EventLifecycle from '../components/event-lifecycle-diagram.vue'
</script>

# Event Lifecycle

This page shows what happens from the moment an event arrives until the caller has an answer. You need it when you want to know what runs first: a guard, a pipe, or the constructor of your controller.

In short: **before hooks → arguments → handler → after or error hooks**.

## Diagram

Click a step to read about it.

<EventLifecycle />

## Steps

<div id="step1" style="transform: translateY(-70px)" />

1. **Incoming event.** A request, a message, a command or a workflow step arrives at its adapter.

<div id="step2" style="transform: translateY(-70px)" />

2. **Create the event context.** The event gets a context of its own. All code that runs for the event can reach it through [composables](/moost/#composable).

<div id="step3" style="transform: translateY(-70px)" />

3. **Find the handler.** The router looks for a handler that matches. If there is none, the event ends with a "not found" error. For HTTP and the CLI, the interceptors of the app still run.

<div id="step4" style="transform: translateY(-70px)" />

4. **Get the controller.** A singleton controller exists already. A `FOR_EVENT` controller is created now, **before any guard has run**, with its constructor arguments and properties. If that fails, the interceptors do not run and the caller gets the error. From here on [`useControllerContext()`](/moost/controller-context) knows the controller, the method and the path.

<div id="step5" style="transform: translateY(-70px)" />

5. **Before hooks.** The before hooks of the [interceptors](/moost/interceptors) run, the lowest priority value first. One of them can refuse the event, or answer it with `reply()`. In both cases the steps 6 and 7 are skipped, and so are the interceptors that have not started.

<div id="step6" style="transform: translateY(-70px)" />

6. **Arguments.** The [resolvers and pipes](/moost/pipes/) produce the arguments of the handler. This is where [validation](/validation/) happens.

<div id="step7" style="transform: translateY(-70px)" />

7. **Handler.** The method runs. What it returns is the answer.

<div id="step8" style="transform: translateY(-70px)" />

8. **After hooks.** If there is an answer, the after hooks run, in the opposite order of step 5. Each can replace the answer. If one throws, the remaining interceptors run their error hooks.

<div id="step9" style="transform: translateY(-70px)" />

9. **Error hooks.** If something threw in the steps 5 to 7, the error hooks run instead, in the same opposite order. Each can replace the error, or solve it by replying with a normal value. Then the remaining interceptors run their after hooks. See [How several hooks work together](/moost/interceptor-hooks#how-several-hooks-work-together).

<div id="step10" style="transform: translateY(-70px)" />

10. **Error.** If an error is left at the end, it is the result of the event.

<div id="step11" style="transform: translateY(-70px)" />

11. **Final response.** The adapter turns the result into its own form: an HTTP response with a status, text in the terminal, a reply to the message. No interceptor runs any more: if this step fails, the caller gets an error.

<div id="step12" style="transform: translateY(-70px)" />

12. **Return the response.** The caller gets it. `FOR_EVENT` instances live until the handler has finished and the response is sent.

## What this means for your code

- **An invalid argument reaches the error hooks.** So an interceptor can give validation errors the same format as all others.
- **A refusal in a before hook reaches only the interceptors that started before it.** An error interceptor for the whole app needs the priority `BEFORE_ALL` to see all of them ([why](/moost/interceptors#order)).
- **Properties of a `FOR_EVENT` controller are filled before the guards run.** Read data that needs a login or a check as an argument of the handler, not as a property.

This page is about one event. What runs once, when the app starts and stops, is on the pages [Startup](/moost/app-init) and [Shutdown](/moost/app-dispose).

## Write your own composables

`moost` exports the functions that work with the event context, so you do not need another package for them: `current()`, `key()`, `cached()`, `run()`, `createEventContext()`, `eventTypeKey` and `useLogger()`. They are explained in the [Wooks documentation](https://wooks.moost.org/wooks/advanced/wooks-context).
