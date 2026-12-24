import { Circular, Injectable } from '../decorators'
import { CycleB } from './circular-b.artifacts'

@Injectable()
export class CycleA {
  readonly name = 'a'

  constructor(@Circular(() => CycleB) public b: CycleB) {}
}
