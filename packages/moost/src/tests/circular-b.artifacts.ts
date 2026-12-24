import { Circular, Injectable } from '../decorators'
import { CycleA } from './circular-a.artifacts'

@Injectable()
export class CycleB {
  readonly name = 'b'

  constructor(@Circular(() => CycleA) public a: CycleA) {}
}
