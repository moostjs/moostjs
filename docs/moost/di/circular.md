# Circular Dependencies

Two classes that ask for each other form a circle: Moost would need the first to create the second, and the second to create the first. `@Circular()` solves this. Put it on both arguments:

```ts
// orders.service.ts
import { Circular, Injectable } from 'moost'
import { CustomersService } from './customers.service'

@Injectable()
export class OrdersService {
  constructor(@Circular(() => CustomersService) private customers: CustomersService) {}

  countFor(customer: string) {
    return customer === 'ann' ? 2 : 0
  }

  label(customer: string) {
    return `Order of ${this.customers.nameOf(customer)}`
  }
}
```

```ts
// customers.service.ts
import { Circular, Injectable } from 'moost'
import { OrdersService } from './orders.service'

@Injectable()
export class CustomersService {
  constructor(@Circular(() => OrdersService) private orders: OrdersService) {}

  nameOf(customer: string) {
    return customer.toUpperCase()
  }

  summary(customer: string) {
    return `${this.nameOf(customer)}: ${this.orders.countFor(customer)} orders`
  }
}
```

The function `() => CustomersService` is called later, when both files are loaded.

::: warning Do not use the other class in the constructor
While the constructor runs, the other instance may not be ready: its properties are missing. Use it in methods.
:::

## The app does not start

**`Cannot access 'CustomersService' before initialization`** comes from JavaScript, not from Moost. TypeScript writes the type of each argument into the compiled code, and at that moment the class does not exist yet. The files above work with Vite. You get the error when both classes are in one file, and with a build by plain `tsc` or Rolldown.

Hide the type behind an alias, and it works everywhere:

```ts
import { Circular, Injectable } from 'moost'
import { CustomersService } from './customers.service'

type Later<T> = T

@Injectable()
export class OrdersService {
  constructor(@Circular(() => CustomersService) private customers: Later<CustomersService>) {}
}
```

**`has no emitted design type`, `has type Object` or `Class is not Injectable`** for a class that has `@Injectable()` usually means that there is a circle without `@Circular()`.

## Better: remove the circle

- Move what both classes need into a third class, and let both ask for that one. Here, `countFor()` could be in an `OrderCounts` class.
- Let one class get what it needs as an argument of the method.

## Next steps

- [Dependency injection](/moost/di/)
- [Error messages](/moost/di/#error-messages) and what they mean
